import * as Speech from 'expo-speech';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Info,
  List,
  Mic,
  Pencil,
  Phone,
  Send,
  Siren,
  Square,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  type TextStyle,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  api,
  type AssistResponse,
  type ProviderDetail,
  type ProviderSummary,
  type Understood,
  type UnderstoodInput,
  type UsualPrice,
} from '@/api';
import { AssistCard } from '@/components/AssistCard';
import { Button } from '@/components/Button';
import { FadeUp } from '@/components/FadeUp';
import { IconButton } from '@/components/IconButton';
import { JarakMark } from '@/components/JarakMark';
import { SignalRings } from '@/components/SignalRings';
import { Txt, useTypeScale } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { useCategories } from '@/lib/categories';
import { EMERGENCY_NUMBERS } from '@/lib/emergency';
import { telUrl, whatsappNumber, whatsappUrl } from '@/lib/links';
import { phoneInText } from '@/lib/phone';
import { formatAmount } from '@/lib/price';
import { parseRadius, radiusPhrase, widerRadius } from '@/lib/radius';
import {
  ASSIST_TEXT_MAX as TEXT_MAX,
  ASSIST_TEXT_MIN as TEXT_MIN,
  ASSIST_ITEM_PAGE as ITEM_PAGE,
  ASSIST_TOP as TOP,
  type Ask,
  type AssistPhase,
  useAssist,
} from '@/lib/useAssist';
import { useVoice, type VoiceProblem } from '@/lib/useVoice';
import { elevation, makeStyles, opacity, press, radius, size, space, type as typeLatin, useTheme } from '@/theme';

// Web only: the field shows focus itself, so the browser's ring is turned off.
const NO_FOCUS_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

export default function AssistScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { s, f, plural, row, rtl, mirror, textAlign, writingDirection, language, distance } = useI18n();
  const styles = useStyles();
  const typeScale = useTypeScale();
  const params = useLocalSearchParams<{ text?: string; listen?: string }>();
  const { byId } = useCategories();

  // A sentence tapped on Home arrives with the link and is asked at once.
  const [initial] = useState(() => (params.text ?? '').slice(0, TEXT_MAX).trim());
  const autoAsk = initial.length >= TEXT_MIN;
  const [text, setText] = useState(initial);
  // The question last sent, shown in the compact bar once there is an answer.
  const [asked, setAsked] = useState(initial);
  // After an answer the big field folds into one line; Edit opens it again.
  const [editing, setEditing] = useState(false);
  const { phase, details, run, ask, retry, fetchDetail } = useAssist(autoAsk);
  const [busy, setBusy] = useState<{ id: string; type: 'whatsapp' | 'call' } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Item answers: how many cards "Show more" has opened, for this answer only.
  const [paging, setPaging] = useState<{ answer: AssistResponse | null; shown: number }>({
    answer: null,
    shown: ITEM_PAGE,
  });
  const [speaking, setSpeaking] = useState(false);
  // Only for the look: the typing field's edge turns signal blue while it has the cursor.
  const [fieldFocused, setFieldFocused] = useState(false);
  // "Speak" on Home opens this screen with listen=1: start listening at once, no keyboard.
  const [autoListen] = useState(() => params.listen === '1' && !autoAsk);

  /** Start a question from a tap: stop reading aloud, close the keyboard, show "Looking…". */
  function start(next: Ask) {
    Speech.stop();
    setSpeaking(false);
    setNotice(null);
    setEditing(false);
    Keyboard.dismiss();
    ask(next);
  }

  const send = (words = text) => {
    const trimmed = words.trim();
    if (trimmed.length < TEXT_MIN) return;
    setText(words);
    setAsked(trimmed);
    start({ kind: 'text', text: trimmed });
  };

  // Speaking: the words appear in the field as they are heard, and are sent when the person stops.
  const voice = useVoice({
    language,
    onPartial: setText,
    onFinal: (words) => send(words.slice(0, TEXT_MAX)),
  });

  function listen() {
    Speech.stop();
    setSpeaking(false);
    setNotice(null);
    Keyboard.dismiss();
    setText('');
    void voice.start();
  }

  // Once something is asked, the question is a one-line bar, unless the person is
  // changing it (Edit) or speaking (the heard words fill the big field).
  const compact = phase.status !== 'idle' && !editing && !voice.listening;

  function edit() {
    // A failed microphone round may have emptied the field: start from the last question.
    if (text.trim().length === 0) setText(asked);
    setEditing(true);
  }

  const listenStarted = useRef(false);
  useEffect(() => {
    if (!autoListen || !voice.available || listenStarted.current) return;
    listenStarted.current = true;
    listen();
    // Once, on arrival; `listen` is a plain function that changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoListen, voice.available]);

  const sendSettings = (understood: UnderstoodInput) => {
    const before = phase.status === 'done' ? phase : null;
    start({ kind: 'understood', understood, text: before?.text ?? text.trim(), draft: before?.draft ?? null });
  };

  // The sentence from Home (the hook already started in "Looking…"), asked once.
  const autoAsked = useRef(false);
  useEffect(() => {
    if (!autoAsk || autoAsked.current) return;
    autoAsked.current = true;
    void run({ kind: 'text', text: initial });
  }, [autoAsk, initial, run]);

  // Stop talking when the screen closes.
  useEffect(() => () => void Speech.stop(), []);

  async function contact(provider: ProviderSummary, type: 'whatsapp' | 'call', draft: string | null) {
    setNotice(null);
    let detail: ProviderDetail | undefined = details[provider.id];
    try {
      if (!detail) {
        setBusy({ id: provider.id, type });
        detail = await fetchDetail(provider.id);
      }
    } catch {
      setBusy(null);
      setNotice(s.assist.errorBody);
      return;
    }
    setBusy(null);
    // Some OpenStreetMap listings have no number: say so instead of opening nothing.
    const phone = detail.phone;
    if (!phone) {
      setNotice(s.provider.noPhone);
      return;
    }
    // A landline has no WhatsApp: say so instead of opening a chat that fails.
    const chatNumber = whatsappNumber(phone, detail.whatsapp);
    if (type === 'whatsapp' && !chatNumber) {
      setNotice(f(s.provider.landlineNoWhatsapp, { phone: phoneInText(phone) }));
      return;
    }
    api.logContactEvent(provider.id, type).catch(() => undefined);
    const url =
      type === 'whatsapp' && chatNumber
        ? // The assistant's draft when there is one, otherwise the usual greeting.
          whatsappUrl(chatNumber, draft ?? s.provider.greeting)
        : telUrl(phone);
    try {
      await Linking.openURL(url);
    } catch {
      setNotice(type === 'whatsapp' ? s.provider.whatsappFailed : f(s.provider.callFailed, { phone: phoneInText(phone) }));
    }
  }

  async function callEmergency(number: string) {
    try {
      await Linking.openURL(telUrl(number));
    } catch {
      setNotice(f(s.provider.callFailed, { phone: phoneInText(number) }));
    }
  }

  /** The full results screen with the same settings, where they can be changed. */
  function openResults(u: Understood) {
    const categories = [...byId.values()];
    const chosen = u.category_slugs
      .map((slug) => categories.find((c) => c.slug === slug))
      .filter((c) => c !== undefined);
    // Results shows one category: several children of one parent become the parent.
    const parents = new Set(chosen.map((c) => c.parent_id));
    const parentId = chosen.length > 1 && parents.size === 1 ? [...parents][0] : null;
    const categoryId = parentId ?? chosen[0]?.id;
    const q = u.q && u.q.trim().length >= TEXT_MIN ? u.q.trim().slice(0, 60) : undefined;
    router.push({
      pathname: '/results',
      params: {
        radius: String(u.radius_m),
        ...(categoryId !== undefined ? { category_id: String(categoryId) } : {}),
        ...(q ? { q } : {}),
        ...(u.max_price !== null && u.price_unit
          ? { max_price: String(u.max_price), price_unit: u.price_unit, price_currency: u.price_currency }
          : {}),
        ...(u.open_now ? { open_now: '1' } : {}),
        ...(u.sort !== 'best' ? { sort: u.sort } : {}),
        ...(u.place
          ? {
              lat: String(u.place.lat),
              lng: String(u.place.lng),
              place: language === 'ar' ? u.place.name_ar : u.place.name_en,
            }
          : {}),
      },
    });
  }

  function suggest(u: Understood | null) {
    const slug = u?.category_slugs[0];
    const category = slug ? [...byId.values()].find((c) => c.slug === slug) : undefined;
    router.push({ pathname: '/suggest', params: category ? { category_id: String(category.id) } : {} });
  }

  /** Reads the summary, any note, and the top three names with how far they are. */
  function readAloud(lines: string[]) {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    const stop = () => setSpeaking(false);
    Speech.speak(lines.join('. '), {
      language: language === 'ar' ? 'ar' : 'en-US',
      rate: 0.9,
      onDone: stop,
      onStopped: stop,
      onError: stop,
    });
  }

  /** Why the microphone gave nothing back, in plain words. */
  function voiceProblemText(problem: VoiceProblem) {
    switch (problem) {
      case 'denied':
        return s.assist.voiceDenied;
      case 'blocked':
        return s.assist.voiceBlocked;
      case 'unheard':
        return s.assist.voiceUnheard;
      case 'network':
        return s.assist.voiceNetwork;
      default:
        return s.assist.voiceFailed;
    }
  }

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const ForwardIcon = rtl ? ArrowLeft : ArrowRight;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const canSend = text.trim().length >= TEXT_MIN;
  const comma = language === 'ar' ? '، ' : ', ';
  /** A note in plain words: a microphone problem. */
  const note = (words: string) => (
    <View style={[styles.note, { flexDirection: row }]}>
      <Info color={colors.textMuted} size={size.icon} strokeWidth={size.stroke} />
      <Txt role="bodyLarge" style={styles.noteText}>
        {words}
      </Txt>
    </View>
  );

  /** One short muted line under the summary: the place was not found, or we looked further. */
  const quietNote = (words: string) => (
    <View key={words} style={[styles.quietNote, { flexDirection: row }]}>
      <Info color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} style={styles.quietIcon} />
      <Txt role="body" color="textMuted" style={styles.noteText}>
        {words}
      </Txt>
    </View>
  );

  /**
   * The summary ("Plumber · near you · 1 km") as one compact pale-blue row that opens the
   * full list (a round ink arrow says so), with Read aloud as a small white disc at its
   * end when there is something to read.
   */
  const summaryRow = (u: Understood, summary: string, spoken: string[] | null) => (
    <View style={[mirror(styles.summary), { flexDirection: row }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={f(s.assist.summaryLabel, { summary })}
        onPress={() => openResults(u)}
        android_ripple={{ color: colors.accentSoft }}
        style={({ pressed }) => [styles.summaryTap, { flexDirection: row }, pressed ? styles.summaryPressed : null]}
      >
        <Txt role="title" color="onAccent" numberOfLines={2} style={styles.noteText}>
          {summary}
        </Txt>
        <View style={styles.summaryGo}>
          <ForwardIcon color={colors.onPrimary} size={size.iconSmall} strokeWidth={size.lineBold} />
        </View>
      </Pressable>
      {spoken ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={speaking ? s.assist.stopReading : s.assist.readAloud}
          accessibilityState={{ selected: speaking }}
          onPress={() => readAloud(spoken)}
          android_ripple={{ color: colors.surfaceTintStrong, borderless: true }}
          style={({ pressed }) => [styles.readButton, pressed ? styles.readButtonPressed : null]}
        >
          {speaking ? (
            <Square color={colors.onPrimarySoft} size={size.icon} strokeWidth={size.lineBold} />
          ) : (
            <Volume2 color={colors.onPrimarySoft} size={size.icon} strokeWidth={size.lineBold} />
          )}
        </Pressable>
      ) : null}
    </View>
  );

  /**
   * A question with big choices: clarify, or two places with one name. Each choice is a
   * 56 dp grey row in the white block with the words and a round ink arrow at its end.
   */
  const choices = (question: string, options: { key: string; label: string; onPress: () => void }[]) => (
    <FadeUp style={styles.block}>
      <View style={[styles.speaker, { flexDirection: row }]}>
        <JarakMark />
        <Txt role="headline" accessibilityRole="header" style={styles.noteText}>
          {question}
        </Txt>
      </View>
      <View style={styles.choices}>
        {options.map((option) => (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            onPress={option.onPress}
            android_ripple={{ color: colors.surfaceTintStrong }}
            style={({ pressed }) => [mirror(styles.choice), { flexDirection: row }, pressed ? styles.choicePressed : null]}
          >
            <Txt role="actionLarge" style={styles.noteText}>
              {option.label}
            </Txt>
            <View style={styles.arrowDisc}>
              <ForwardIcon color={colors.onPrimary} size={size.iconSmall} strokeWidth={size.lineBold} />
            </View>
          </Pressable>
        ))}
      </View>
    </FadeUp>
  );

  function answer(done: Extract<AssistPhase, { status: 'done' }>) {
    const { response, draft } = done;
    const u = response.understood;

    if (response.kind === 'emergency') {
      // Serious and plain: the error colours, a solid red disc with the siren, red Call buttons.
      return (
        <FadeUp>
          <View style={styles.emergency} accessibilityRole="alert">
            <View style={[styles.emergencyHead, { flexDirection: row }]}>
              <View style={styles.emergencyDisc}>
                <Siren color={colors.onDanger} size={size.iconLarge} strokeWidth={size.lineBold} />
              </View>
              <Txt role="headline" color="onDangerSoft" style={styles.noteText}>
                {s.assist.emergencyTitle}
              </Txt>
            </View>
            <Txt role="bodyLarge" color="onDangerSoft">
              {s.assist.emergencyBody}
            </Txt>
            <View style={styles.stack}>
              {EMERGENCY_NUMBERS.map(({ key, number }) => (
                <Button
                  key={key}
                  label={`${s.assist[key]}  ${number}`}
                  accessibilityLabel={f(s.assist.emergencyCall, { name: s.assist[key], number })}
                  icon={Phone}
                  variant="danger"
                  large
                  onPress={() => void callEmergency(number)}
                />
              ))}
            </View>
          </View>
        </FadeUp>
      );
    }

    if (response.kind === 'off_topic' || response.kind === 'unavailable') {
      // `unavailable` never gets here (it becomes a name search), but nothing is left blank.
      // Jarak AI's own words: its amber mark beside the line.
      return (
        <FadeUp style={[styles.block, styles.speaker, { flexDirection: row }]}>
          <JarakMark />
          <Txt role="bodyLargeStrong" style={styles.noteText}>
            {s.assist.offTopic}
          </Txt>
        </FadeUp>
      );
    }

    if (response.kind === 'clarify' && response.question) {
      return choices(
        response.question.text,
        response.question.options.map((option, i) => ({
          key: String(i),
          label: option.label,
          onPress: () => sendSettings(option.understood),
        })),
      );
    }

    if (response.place_options && response.place_options.length > 0 && u) {
      const first = response.place_options[0];
      return choices(
        f(s.assist.placeQuestion, { place: language === 'ar' ? first.name_ar : first.name_en }),
        response.place_options.map((place) => ({
          key: place.slug,
          label: language === 'ar' ? `${place.name_ar}، ${place.district}` : `${place.name_en}, ${place.district}`,
          onPress: () => sendSettings({ ...u, place: { slug: place.slug } }),
        })),
      );
    }

    if (!u || !response.results) return null;

    const items = response.results.items;
    const total = response.results.total;
    const radiusM = parseRadius(u.radius_m);
    const where = radiusPhrase(s, radiusM);
    const notes = [
      response.place_unknown ? f(s.assist.placeUnknown, { place: response.place_unknown }) : null,
      response.widened && total > 0 ? f(s.assist.widened, { where }) : null,
    ].filter((line) => line !== null);
    const summary = response.summary ?? '';
    // An item answer (docs/RAG.md): every card says why it is here; 4 at a time.
    const matches = response.item_matches ?? null;
    const itemMode = matches !== null && matches.length === items.length;
    const shown = paging.answer === response ? paging.shown : ITEM_PAGE;
    const top = itemMode ? items.slice(0, shown) : items.slice(0, TOP);
    const matchOf = (id: string) => matches?.find((m) => m.provider_id === id) ?? null;
    const itemWord = (language === 'ar' ? u.item_ar : u.item_en) ?? u.item_en ?? u.item_ar ?? '';
    if (response.item_found === false && itemWord) notes.push(f(s.assist.itemMissing, { item: itemWord }));
    const check =
      response.usual_price && u.quoted_amount != null
        ? priceCheck(response.usual_price, u.quoted_amount, u.price_currency)
        : null;

    /** The summary with its notes tight under it, as one group. It lands first; the rest follows. */
    const head = (spoken: string[] | null) => (
      <FadeUp style={styles.head}>
        {summaryRow(u, summary, spoken)}
        {notes.map(quietNote)}
      </FadeUp>
    );

    if (items.length === 0) {
      const wider = widerRadius(radiusM);
      return (
        <View style={styles.stack}>
          {head(null)}
          <FadeUp index={1} style={styles.block}>
            <Txt role="headline" accessibilityRole="header">
              {s.assist.emptyTitle}
            </Txt>
            <Txt role="bodyLarge" color="textMuted">
              {wider ? s.assist.emptyBody : s.assist.emptyCityBody}
            </Txt>
            <View style={styles.stack}>
              {wider ? (
                <Button
                  label={s.assist.searchWider}
                  accessibilityLabel={`${s.assist.searchWider}, ${radiusPhrase(s, wider)}`}
                  large
                  onPress={() => sendSettings({ ...u, radius_m: wider })}
                />
              ) : null}
              <Button
                label={s.assist.suggest}
                variant={wider ? 'tonal' : 'primary'}
                large
                onPress={() => suggest(u)}
              />
            </View>
          </FadeUp>
        </View>
      );
    }

    const spoken = [
      summary,
      ...notes,
      ...top.map((p) =>
        p.distance_m !== null ? `${p.name}${comma}${f(s.provider.away, { distance: distance(p.distance_m) })}` : p.name,
      ),
    ];

    return (
      <View style={styles.stack}>
        {head(spoken)}
        {check}
        {notice ? (
          <View style={styles.notice} accessibilityRole="alert">
            <Txt role="body" color="onDangerSoft">
              {notice}
            </Txt>
          </View>
        ) : null}
        {/* The top three land one after another, under the summary. */}
        {top.map((provider, i) => (
          <FadeUp key={provider.id} index={i + 1}>
            <AssistCard
              provider={provider}
              match={itemMode ? matchOf(provider.id) : null}
              busy={busy?.id === provider.id ? busy.type : null}
              onOpen={() => router.push({ pathname: '/provider/[id]', params: { id: provider.id } })}
              onWhatsApp={() => void contact(provider, 'whatsapp', draft)}
              onCall={() => void contact(provider, 'call', draft)}
            />
          </FadeUp>
        ))}
        {itemMode && items.length > shown ? (
          // The next 4 are already in the answer: no new question to the AI.
          <FadeUp index={1}>
            <Button
              label={s.assist.showMore}
              accessibilityLabel={f(s.assist.showMoreLabel, { n: Math.min(ITEM_PAGE, items.length - shown) })}
              icon={List}
              variant="white"
              large
              onPress={() => setPaging({ answer: response, shown: shown + ITEM_PAGE })}
              style={styles.raised}
            />
          </FadeUp>
        ) : null}
        {!itemMode && total > TOP ? (
          <FadeUp index={top.length + 1}>
            <Button
              label={plural(s.assist.seeAll, total)}
              icon={List}
              variant="white"
              large
              onPress={() => openResults(u)}
              style={styles.raised}
            />
          </FadeUp>
        ) : null}
      </View>
    );
  }

  /**
   * "Is $80 fair for brake pads?" (FAIR_PRICE.md 3.4): what most people pay here, and where
   * the quoted amount sits. Neutral words only; the number comes from the database.
   */
  function priceCheck(usual: UsualPrice, quoted: number, currency: Understood['price_currency']) {
    const money = (n: number) => formatAmount(s, n, 'USD');
    const job = language === 'ar' ? (usual.job.name_ar ?? usual.job.name_en) : usual.job.name_en;
    // The usual price is in dollars: a quote in lira is only compared when it is in dollars too.
    const verdict =
      currency !== 'USD'
        ? null
        : quoted > usual.high
          ? s.assist.priceCheckAbove
          : quoted < usual.low
            ? s.assist.priceCheckBelow
            : s.assist.priceCheckInside;
    return (
      <FadeUp index={1} style={[styles.block, styles.priceCheck]}>
        <Txt role="title" accessibilityRole="header">
          {f(s.assist.priceCheckTitle, { amount: formatAmount(s, quoted, currency) })}
        </Txt>
        <Txt role="bodyLarge">
          {f(s.assist.priceCheckRange, {
            region: s.fairPrice.regionIn[usual.region],
            range: `${money(usual.low)}–${money(usual.high)}`,
            job,
            typical: money(usual.typical),
          })}
        </Txt>
        {verdict ? <Txt role="bodyLargeStrong">{verdict}</Txt> : null}
        <Txt role="label" color="textMuted">
          {usual.source === 'survey' ? s.fairPrice.survey : s.fairPrice.estimate}
        </Txt>
      </FadeUp>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={[styles.column, mirror(styles.bar), { flexDirection: row }]}>
        <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        <JarakMark style={mirror(styles.barMark)} />
        <Txt role="headline" accessibilityRole="header" numberOfLines={1} style={styles.barTitle}>
          {s.assist.title}
        </Txt>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.huge }]}
      >
        <View style={[styles.column, styles.page]}>
          {compact ? (
            // After an answer: the question as one white line, with the microphone and Edit.
            <View style={[mirror(styles.askedBar), { flexDirection: row }]}>
              {/* Tapping the words also opens them; screen readers use the Edit button. */}
              <Pressable
                onPress={edit}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.askedTap}
              >
                <Txt role="bodyLarge" numberOfLines={1} content>
                  {asked}
                </Txt>
              </Pressable>
              {voice.available ? (
                <IconButton
                  icon={Mic}
                  label={s.assist.speak}
                  onPress={listen}
                  color={colors.onPrimarySoft}
                  style={styles.askedMic}
                />
              ) : null}
              <Button
                label={s.assist.edit}
                accessibilityLabel={f(s.assist.editLabel, { text: asked })}
                icon={Pencil}
                variant="tonal"
                compact
                onPress={edit}
              />
            </View>
          ) : (
            <>
            {/* Nothing asked yet: the question in big calm words, the way Home's Jarak AI row asks it. */}
            {phase.status === 'idle' ? (
              <View style={styles.intro}>
                <Txt role="display" accessibilityRole="header">
                  {s.assist.inputLabel}
                </Txt>
                <Txt role="bodyLarge" color="textMuted">
                  {voice.available ? s.assist.hintVoice : s.assist.hint}
                </Txt>
              </View>
            ) : null}
            {/* The question: a big white field, then Speak and Send. */}
            <View style={[styles.field, fieldFocused || voice.listening ? styles.fieldFocused : null]}>
              {voice.listening ? (
                // While listening: a clear sign at the top of the field; the words fill in under it.
                <View style={[styles.listeningHead, { flexDirection: row }]} accessibilityLiveRegion="polite" accessible>
                  <View style={styles.listeningDisc}>
                    <Mic color={colors.signal} size={size.iconLarge} strokeWidth={size.lineBold} />
                  </View>
                  <View style={styles.noteText}>
                    <Txt role="headline">{s.assist.listening}</Txt>
                    <Txt role="bodyLarge" color="textMuted">
                      {s.assist.listeningBody}
                    </Txt>
                  </View>
                </View>
              ) : null}
              <View style={[styles.fieldTop, { flexDirection: row }]}>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  editable={!voice.listening}
                  multiline
                  // On arrival with nothing asked, and when Edit opens the field again.
                  autoFocus={editing || (!autoAsk && !autoListen)}
                  maxLength={TEXT_MAX}
                  placeholder={s.assist.placeholder}
                  placeholderTextColor={colors.textSubtle}
                  accessibilityLabel={s.assist.inputLabel}
                  accessibilityHint={s.assist.hint}
                  // The keyboard's Enter key sends, the way people expect in a chat.
                  returnKeyType="send"
                  enterKeyHint="send"
                  submitBehavior="blurAndSubmit"
                  onSubmitEditing={() => send()}
                  onFocus={() => setFieldFocused(true)}
                  onBlur={() => setFieldFocused(false)}
                  selectionColor={colors.signal}
                  textAlignVertical="top"
                  // Tall while nothing is asked yet; once there is an answer it shrinks, so the answer starts higher.
                  style={[
                    styles.input,
                    typeScale.input,
                    phase.status === 'idle' ? styles.inputTall : null,
                    NO_FOCUS_RING,
                    { textAlign, writingDirection },
                  ]}
                />
                {text.length > 0 && !voice.listening ? (
                  <IconButton icon={X} label={s.assist.clear} onPress={() => setText('')} color={colors.textMuted} />
                ) : null}
              </View>
            </View>
            {voice.listening ? (
              <Button label={s.assist.stopListening} icon={Square} large onPress={voice.stop} />
            ) : (
              <View style={[styles.actions, { flexDirection: row }]}>
                {/* Only in a build with the speech module: Expo Go and the web never show it. */}
                {voice.available ? (
                  <Button
                    label={s.assist.speak}
                    accessibilityHint={s.assist.speakHint}
                    icon={Mic}
                    variant="tonal"
                    large
                    disabled={phase.status === 'loading'}
                    onPress={listen}
                    style={styles.action}
                  />
                ) : null}
                <Button
                  label={s.assist.send}
                  accessibilityHint={canSend ? undefined : s.assist.sendHint}
                  icon={Send}
                  directional
                  large
                  disabled={!canSend || phase.status === 'loading'}
                  onPress={() => send()}
                  style={styles.action}
                />
              </View>
            )}
            </>
          )}
          {voice.problem ? (
            <View style={styles.stack} accessibilityLiveRegion="polite">
              {note(voiceProblemText(voice.problem))}
              {voice.problem === 'blocked' ? (
                <Button
                  label={s.assist.openSettings}
                  variant="tonal"
                  large
                  onPress={() => {
                    voice.clearProblem();
                    Linking.openSettings().catch(() => undefined);
                  }}
                />
              ) : null}
            </View>
          ) : null}

          {/* The answer. Screen readers hear it as it arrives. */}
          <View accessibilityLiveRegion="polite" style={styles.stack}>
            {phase.status === 'loading' ? (
              // Quiet: the Jarak AI mark at the centre of pale signal rings, one ring sweeping
              // out a few times (then resting; never under Reduce Motion).
              <FadeUp>
                <View style={[styles.block, mirror(styles.looking), { flexDirection: row }]} accessible>
                  <View style={styles.lookingMark}>
                    <SignalRings size={size.assistRings} color={colors.lineOnSurface} pulse style={styles.lookingRings} />
                    <JarakMark />
                  </View>
                  <View style={styles.noteText}>
                    <Txt role="headline">{s.assist.looking}</Txt>
                    <Txt role="bodyLarge" color="textMuted">
                      {s.assist.lookingBody}
                    </Txt>
                  </View>
                </View>
              </FadeUp>
            ) : null}

            {phase.status === 'error' ? (
              <View style={styles.errorBlock} accessibilityRole="alert">
                <View style={[styles.emergencyHead, { flexDirection: row }]}>
                  <WifiOff color={colors.onDangerSoft} size={size.iconLarge} strokeWidth={size.stroke} />
                  <Txt role="headline" color="onDangerSoft" style={styles.noteText}>
                    {s.assist.errorTitle}
                  </Txt>
                </View>
                <Txt role="bodyLarge" color="onDangerSoft">
                  {phase.rateLimited ? s.assist.rateLimited : s.assist.errorBody}
                </Txt>
                {phase.rateLimited ? null : (
                  <Button
                    label={s.common.tryAgain}
                    large
                    onPress={() => {
                      Keyboard.dismiss();
                      retry();
                    }}
                  />
                )}
              </View>
            ) : null}

            {phase.status === 'done' ? answer(phase) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.background,
  },
  column: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
  },
  bar: {
    alignItems: 'center',
    gap: space.xs,
    paddingStart: space.xs,
    paddingEnd: space.lg,
    paddingVertical: space.xs,
  },
  // A little air between the amber Jarak AI mark and the name.
  barMark: {
    marginEnd: space.xs,
  },
  barTitle: {
    flex: 1,
  },
  scroll: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  page: {
    gap: space.md,
  },
  stack: {
    gap: space.md,
  },
  // Nothing asked yet: the question in `display`, one muted line under it.
  intro: {
    gap: space.xs,
    paddingHorizontal: space.xs,
    paddingTop: space.sm,
    paddingBottom: space.xs,
  },
  // The typing field: a white card, big type. Its edge turns signal blue while it has the
  // cursor or the microphone is listening (the edge is always there, so nothing moves).
  field: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    borderWidth: size.lineBold,
    borderColor: c.surface,
    padding: space.md,
    gap: space.sm,
    boxShadow: elevation.card,
  },
  fieldFocused: {
    borderColor: c.signal,
  },
  listeningHead: {
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.sm,
    paddingTop: space.xs,
  },
  // A pale-blue disc with the blue microphone: the "listening" sign.
  listeningDisc: {
    width: size.buttonLarge,
    height: size.buttonLarge,
    borderRadius: radius.pill,
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    gap: space.md,
  },
  action: {
    flex: 1,
  },
  fieldTop: {
    alignItems: 'flex-start',
  },
  input: {
    ...typeLatin.input,
    flex: 1,
    minWidth: 0,
    minHeight: size.touch,
    color: c.text,
    paddingHorizontal: space.sm,
    paddingVertical: space.sm,
  },
  inputTall: {
    minHeight: size.askInput,
  },
  // A white card for a question, a message or "Looking…".
  block: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.lg,
    boxShadow: elevation.card,
  },
  // The price check: the block's white card, tighter, with an amber edge glow from the logo.
  priceCheck: {
    gap: space.sm,
    borderWidth: size.lineMid,
    borderColor: c.signatureSoft,
  },
  // The white "See all" pill lifts off the ground like the cards above it.
  raised: {
    boxShadow: elevation.card,
  },
  // Jarak AI speaking: its mark beside its words, lined up with the first line.
  speaker: {
    alignItems: 'flex-start',
    gap: space.md,
  },
  choices: {
    gap: space.sm,
  },
  // One choice: a 56 dp grey row, the words, then a round ink arrow at its end.
  choice: {
    alignItems: 'center',
    gap: space.md,
    minHeight: size.buttonLarge,
    backgroundColor: c.surfaceInset,
    borderRadius: radius.md,
    paddingStart: space.lg,
    paddingEnd: space.md,
    paddingVertical: space.sm,
    overflow: 'hidden',
  },
  choicePressed: {
    backgroundColor: c.surfaceTintStrong,
    transform: [{ scale: press.scale }],
  },
  arrowDisc: {
    width: size.arrowDisc,
    height: size.arrowDisc,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  looking: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingStart: space.sm,
  },
  // The rings fill their square; the mark sits at their centre.
  lookingMark: {
    width: size.assistRings,
    height: size.assistRings,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lookingRings: {
    position: 'absolute',
  },
  note: {
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.xs,
  },
  noteText: {
    flex: 1,
    minWidth: 0,
  },
  // The question after an answer: one white pill line, with the microphone and Edit at its end.
  askedBar: {
    alignItems: 'center',
    gap: space.xs,
    minHeight: size.buttonLarge,
    backgroundColor: c.surface,
    borderRadius: radius.pill,
    paddingStart: space.lg,
    paddingEnd: space.xs,
    paddingVertical: space.xxs,
    boxShadow: elevation.card,
  },
  askedTap: {
    flex: 1,
    minWidth: 0,
    minHeight: size.touch,
    justifyContent: 'center',
  },
  askedMic: {
    backgroundColor: c.surfaceInset,
  },
  // The summary and its notes, kept tight together.
  head: {
    gap: space.sm,
  },
  // The summary: one pale-blue row that opens the full list, Read aloud at its end.
  summary: {
    alignItems: 'center',
    gap: space.xs,
    minHeight: size.buttonLarge,
    backgroundColor: c.accent,
    borderRadius: radius.lg,
    paddingStart: space.lg,
    paddingEnd: space.xs,
    paddingVertical: space.xs,
    overflow: 'hidden',
  },
  summaryTap: {
    flex: 1,
    minWidth: 0,
    minHeight: size.touch,
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.md,
  },
  summaryPressed: {
    opacity: opacity.pressed,
  },
  // The round ink "open" arrow.
  summaryGo: {
    width: size.arrowDisc,
    height: size.arrowDisc,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readButton: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readButtonPressed: {
    backgroundColor: c.surfaceInset,
  },
  quietNote: {
    alignItems: 'flex-start',
    gap: space.xs + space.xxs,
    paddingHorizontal: space.sm,
  },
  // Lines the small icon up with the first line of 24 dp text.
  quietIcon: {
    marginTop: space.xs,
  },
  emergency: {
    backgroundColor: c.dangerSoft,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.md,
  },
  emergencyHead: {
    alignItems: 'center',
    gap: space.md,
  },
  // The siren on a solid red disc: the one strong red mark outside the Call buttons.
  emergencyDisc: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.pill,
    backgroundColor: c.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBlock: {
    backgroundColor: c.dangerSoft,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.md,
  },
  notice: {
    backgroundColor: c.dangerSoft,
    borderRadius: radius.md,
    padding: space.md,
  },
}));
