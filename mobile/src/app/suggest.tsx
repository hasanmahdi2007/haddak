import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  HeartHandshake,
  LockKeyhole,
  Search,
  X,
} from 'lucide-react-native';
import { useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  type TextStyle,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, ApiError, type Category } from '@/api';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { StateView } from '@/components/StateView';
import { Txt, useTypeScale } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { useCategories } from '@/lib/categories';
// The same phone rules as every other form (one copy, so they cannot drift apart).
import { cleanPhone, PHONE_EXAMPLE, PHONE_PATTERN as PHONE } from '@/lib/phone';
import { elevation, makeStyles, radius, size, space, type as typeScale, useTheme } from '@/theme';

/** Limits of POST /suggestions (docs/API.md). */
const NAME_MAX = 100;
const AREA_MAX = 100;
const NOTE_MAX = 500;
/** How many category rows show before the list scrolls. */
const VISIBLE_CATEGORIES = 5;

// Web only: the field's own signal-blue edge shows focus, so the browser's ring is turned off.
const NO_FOCUS_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

type FieldKey = 'name' | 'phone' | 'category' | 'area' | 'note';
type Failure = 'rateLimited' | 'other';

interface FieldProps {
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string | null;
  /** Small text at the end of the label line (the note's character count). */
  aside?: string;
  onLayoutY: (y: number) => void;
  children: ReactNode;
}

/**
 * One question of the form: its label, the field, then a hint or the error.
 * The label and the lines under the field are set in by the field's own
 * padding, so the words line up with the text typed inside the pill.
 */
function Field({ label, optional, hint, error, aside, onLayoutY, children }: FieldProps) {
  const { colors } = useTheme();
  const { s, row } = useI18n();
  const styles = useStyles();
  return (
    <View style={styles.field} onLayout={(event) => onLayoutY(event.nativeEvent.layout.y)}>
      <View style={[styles.labelRow, { flexDirection: row }]}>
        <Txt role="bodyStrong" style={styles.labelText}>
          {label}
          {optional ? (
            <Txt role="label" color="textSubtle">
              {' '}
              ({s.suggest.optional})
            </Txt>
          ) : null}
        </Txt>
        {aside ? (
          <Txt role="caption" color="textSubtle" ltr>
            {aside}
          </Txt>
        ) : null}
      </View>
      {children}
      {error ? (
        // An alert, so a screen reader says the message as soon as it appears.
        <View
          style={[styles.under, styles.message, { flexDirection: row }]}
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          accessibilityLabel={error}
        >
          <View style={styles.messageIcon}>
            <CircleAlert color={colors.danger} size={size.iconSmall} strokeWidth={size.stroke} />
          </View>
          <Txt role="label" color="danger" style={styles.messageText}>
            {error}
          </Txt>
        </View>
      ) : hint ? (
        <Txt role="caption" color="textSubtle" style={styles.under}>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

export default function SuggestScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { s, f, row, rtl, alignStart, textAlign, writingDirection, categoryName } = useI18n();
  const styles = useStyles();
  const font = useTypeScale().body;
  const params = useLocalSearchParams<{ category_id?: string }>();
  const categories = useCategories();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // Coming from an empty Results list, the category searched for is filled in already.
  const [categoryId, setCategoryId] = useState<number | null>(() =>
    params.category_id ? Number(params.category_id) : null,
  );
  const [area, setArea] = useState('');
  const [note, setNote] = useState('');

  const [pickerOpen, setPickerOpen] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState('');
  const [focused, setFocused] = useState<FieldKey | 'categorySearch' | null>(null);
  // Errors stay hidden until the first try to send; after that they update while typing.
  const [showErrors, setShowErrors] = useState(false);
  const [sending, setSending] = useState(false);
  // Set at once on the first tap, so a second quick tap (before the button turns busy) does nothing.
  const inFlight = useRef(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState(false);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const nameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const phoneRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Where each field starts inside the list of fields, and where that list starts
  // inside the scrolling page (under the pale-blue block). Measured as they are laid out.
  const fieldY = useRef<Partial<Record<FieldKey, number>>>({});
  const fieldsY = useRef(0);

  const phoneExample = PHONE_EXAMPLE;
  const nameProblem = name.trim().length === 0 ? s.suggest.nameRequired : null;
  const phoneProblem =
    phone.trim().length > 0 && !PHONE.test(cleanPhone(phone))
      ? f(s.suggest.phoneInvalid, { example: phoneExample })
      : null;
  const nameError = showErrors ? nameProblem : null;
  const phoneError = showErrors ? phoneProblem : null;

  // Top-level categories, each followed by its sub-categories, filtered by the search box.
  const options = useMemo(() => {
    const all: { category: Category; parent: Category | null }[] = [];
    for (const parent of categories.tree) {
      all.push({ category: parent, parent: null });
      for (const child of parent.children) all.push({ category: child, parent });
    }
    const wanted = categoryQuery.trim().toLowerCase();
    if (!wanted) return all;
    return all.filter(({ category, parent }) =>
      [category.name_en, category.name_ar, parent?.name_en, parent?.name_ar].some((text) =>
        text?.toLowerCase().includes(wanted),
      ),
    );
  }, [categories.tree, categoryQuery]);

  const chosen = categoryId !== null ? categories.byId.get(categoryId) : undefined;
  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const goHome = () => (router.canGoBack() ? router.dismissTo('/') : router.replace('/'));

  // Bring the field being typed in to the top of the page, clear of the keyboard.
  // The short wait lets the keyboard finish opening first.
  const onFieldFocus = (key: FieldKey | 'categorySearch') => {
    setFocused(key);
    const y = fieldY.current[key === 'categorySearch' ? 'category' : key];
    if (y === undefined) return;
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, fieldsY.current + y - space.md), animated: true }), 250);
  };

  const submit = async () => {
    if (nameProblem || phoneProblem) {
      setShowErrors(true);
      // Say the first problem and put the cursor in that field.
      AccessibilityInfo.announceForAccessibility(nameProblem ?? phoneProblem ?? '');
      (nameProblem ? nameRef : phoneRef).current?.focus();
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setFailure(null);
    try {
      await api.submitSuggestion({
        name: name.trim(),
        // Empty optional fields are left out of the request.
        phone: phone.trim() ? cleanPhone(phone) : undefined,
        category_id: chosen?.id,
        area_name: area.trim() || undefined,
        note: note.trim() || undefined,
        // No lat/lng: the sender is usually not at the business, and the privacy
        // policy promises we never store the user's own location.
      });
      setDone(true);
      AccessibilityInfo.announceForAccessibility(s.suggest.successTitle);
    } catch (cause) {
      // 429 means too many suggestions from this connection in the last hour.
      setFailure(cause instanceof ApiError && cause.status === 429 ? 'rateLimited' : 'other');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const inputStyle = (key: FieldKey, error?: string | null) => [
    styles.input,
    font,
    NO_FOCUS_RING,
    { textAlign, writingDirection },
    focused === key ? styles.inputFocused : null,
    error ? styles.inputError : null,
  ];

  // The top bar holds only the way back. The title lives in the pale-blue block below it.
  const bar = (
    <View style={[styles.column, styles.bar, { flexDirection: row }]}>
      <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
    </View>
  );

  if (done) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        {bar}
        <View style={styles.column}>
          <StateView
            icon={HeartHandshake}
            title={s.suggest.successTitle}
            body={s.suggest.successBody}
            actionLabel={s.suggest.successAction}
            onAction={goHome}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {bar}
      {/* Shrinks the page by the keyboard's height, so the send button rides above the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled">
          {/* The only child of the scrolling page, so a position measured inside it is a scroll position. */}
          <View style={[styles.column, styles.page]}>
            {/* What this screen is for: one pale-blue block, the icon on a signal-blue square, then the words. */}
            <View style={styles.intro}>
              <View style={[styles.introIcon, { alignSelf: alignStart }]}>
                <HeartHandshake color={colors.onSignal} size={size.iconLarge} strokeWidth={size.stroke} />
              </View>
              <View style={styles.introWords}>
                <Txt role="display" color="onAccent" accessibilityRole="header">
                  {s.suggest.title}
                </Txt>
                <Txt color="onAccent">{s.suggest.intro}</Txt>
              </View>
            </View>

            <View style={styles.fields} onLayout={(event) => (fieldsY.current = event.nativeEvent.layout.y)}>
              <Field label={s.suggest.name} error={nameError} onLayoutY={(y) => (fieldY.current.name = y)}>
                <TextInput
                  ref={nameRef}
                  value={name}
                  onChangeText={setName}
                  onFocus={() => onFieldFocus('name')}
                  onBlur={() => setFocused(null)}
                  placeholder={s.suggest.namePlaceholder}
                  placeholderTextColor={colors.textSubtle}
                  accessibilityLabel={s.suggest.name}
                  accessibilityHint={nameError ?? undefined}
                  aria-invalid={nameError ? true : undefined}
                  autoCapitalize="words"
                  autoCorrect={false}
                  returnKeyType="next"
                  onSubmitEditing={() => phoneRef.current?.focus()}
                  maxLength={NAME_MAX}
                  selectionColor={colors.signal}
                  style={inputStyle('name', nameError)}
                />
              </Field>

              <Field
                label={s.suggest.phone}
                optional
                hint={f(s.suggest.phoneHint, { example: phoneExample })}
                error={phoneError}
                onLayoutY={(y) => (fieldY.current.phone = y)}
              >
                <TextInput
                  ref={phoneRef}
                  value={phone}
                  onChangeText={setPhone}
                  onFocus={() => onFieldFocus('phone')}
                  onBlur={() => setFocused(null)}
                  placeholder="+961 70 123 456"
                  placeholderTextColor={colors.textSubtle}
                  accessibilityLabel={s.suggest.phone}
                  accessibilityHint={phoneError ?? f(s.suggest.phoneHint, { example: phoneExample })}
                  aria-invalid={phoneError ? true : undefined}
                  keyboardType="phone-pad"
                  inputMode="tel"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  maxLength={24}
                  selectionColor={colors.signal}
                  // A phone number reads left to right in Arabic too.
                  style={[inputStyle('phone', phoneError), styles.ltr]}
                />
              </Field>

              {categories.status === 'ready' ? (
                <Field label={s.suggest.category} optional onLayoutY={(y) => (fieldY.current.category = y)}>
                  {/* The closed picker looks like the other fields; opening it adds a grey block of choices under it. */}
                  <View
                    style={[styles.input, styles.picker, { flexDirection: row }, pickerOpen ? styles.inputFocused : null]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${s.suggest.category}, ${chosen ? categoryName(chosen) : s.suggest.categoryChoose}`}
                      accessibilityState={{ expanded: pickerOpen }}
                      onPress={() => setPickerOpen((open) => !open)}
                      style={[styles.pickerMain, { flexDirection: row }]}
                    >
                      <Txt color={chosen ? 'text' : 'textSubtle'} numberOfLines={1} style={styles.pickerText}>
                        {chosen ? categoryName(chosen) : s.suggest.categoryChoose}
                      </Txt>
                      {chosen ? null : pickerOpen ? (
                        <ChevronUp color={colors.text} size={size.icon} strokeWidth={size.stroke} />
                      ) : (
                        <ChevronDown color={colors.text} size={size.icon} strokeWidth={size.stroke} />
                      )}
                    </Pressable>
                    {chosen ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={s.suggest.categoryClear}
                        onPress={() => setCategoryId(null)}
                        style={styles.pickerClear}
                      >
                        <X color={colors.text} size={size.icon} strokeWidth={size.stroke} />
                      </Pressable>
                    ) : null}
                  </View>

                  {pickerOpen ? (
                    <View style={styles.panel}>
                      {/* A white pill inside the grey block, the same way the facts strip sits in a card. */}
                      <View style={[styles.panelSearch, { flexDirection: row }]}>
                        <Search color={colors.textMuted} size={size.icon} strokeWidth={size.stroke} />
                        <TextInput
                          value={categoryQuery}
                          onChangeText={setCategoryQuery}
                          onFocus={() => onFieldFocus('categorySearch')}
                          onBlur={() => setFocused(null)}
                          placeholder={s.suggest.categorySearch}
                          placeholderTextColor={colors.textSubtle}
                          accessibilityLabel={s.suggest.categorySearch}
                          autoCorrect={false}
                          returnKeyType="search"
                          selectionColor={colors.signal}
                          style={[styles.panelInput, font, NO_FOCUS_RING, { textAlign, writingDirection }]}
                        />
                      </View>
                      {/* A short list that scrolls inside the page. */}
                      <ScrollView
                        nestedScrollEnabled
                        keyboardShouldPersistTaps="handled"
                        style={{ maxHeight: size.touch * VISIBLE_CATEGORIES + size.touch / 2 }}
                      >
                        {options.length === 0 ? (
                          <Txt color="textMuted" style={styles.panelEmpty}>
                            {s.suggest.categoryNone}
                          </Txt>
                        ) : null}
                        {options.map(({ category, parent }) => {
                          const active = category.id === categoryId;
                          return (
                            <Pressable
                              key={category.id}
                              accessibilityRole="button"
                              accessibilityLabel={
                                parent ? `${categoryName(category)}, ${categoryName(parent)}` : categoryName(category)
                              }
                              accessibilityState={{ selected: active }}
                              onPress={() => {
                                setCategoryId(category.id);
                                setPickerOpen(false);
                                setCategoryQuery('');
                              }}
                              android_ripple={{ color: colors.surfaceTintStrong }}
                              style={({ pressed }) => [
                                styles.option,
                                { flexDirection: row },
                                pressed ? styles.optionPressed : null,
                              ]}
                            >
                              <View style={styles.optionText}>
                                <Txt role={parent ? 'body' : 'bodyStrong'} numberOfLines={1}>
                                  {categoryName(category)}
                                </Txt>
                                {parent ? (
                                  <Txt role="caption" color="textSubtle" numberOfLines={1}>
                                    {categoryName(parent)}
                                  </Txt>
                                ) : null}
                              </View>
                              {active ? (
                                <Check color={colors.primary} size={size.icon} strokeWidth={size.strokeBold} />
                              ) : null}
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  ) : null}
                </Field>
              ) : null}

              <Field label={s.suggest.area} optional onLayoutY={(y) => (fieldY.current.area = y)}>
                <TextInput
                  value={area}
                  onChangeText={setArea}
                  onFocus={() => onFieldFocus('area')}
                  onBlur={() => setFocused(null)}
                  placeholder={s.suggest.areaPlaceholder}
                  placeholderTextColor={colors.textSubtle}
                  accessibilityLabel={s.suggest.area}
                  autoCapitalize="words"
                  maxLength={AREA_MAX}
                  selectionColor={colors.signal}
                  style={inputStyle('area')}
                />
              </Field>

              <Field
                label={s.suggest.note}
                optional
                aside={note.length > 0 ? `${note.length} / ${NOTE_MAX}` : undefined}
                onLayoutY={(y) => (fieldY.current.note = y)}
              >
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  onFocus={() => onFieldFocus('note')}
                  onBlur={() => setFocused(null)}
                  placeholder={s.suggest.notePlaceholder}
                  placeholderTextColor={colors.textSubtle}
                  accessibilityLabel={s.suggest.note}
                  multiline
                  maxLength={NOTE_MAX}
                  selectionColor={colors.signal}
                  style={[inputStyle('note'), styles.inputMultiline]}
                />
              </Field>
            </View>

            <View style={[styles.privacy, { flexDirection: row }]}>
              <LockKeyhole color={colors.textSubtle} size={size.iconSmall} strokeWidth={size.stroke} />
              <Txt role="caption" color="textSubtle" style={styles.messageText}>
                {s.suggest.privacy}
              </Txt>
            </View>
          </View>
        </ScrollView>

        {/* Outside the scrolling page, so the button is always on screen, above the keyboard too. */}
        <View style={[styles.dock, { paddingBottom: insets.bottom + space.md }]}>
          <View style={[styles.column, styles.dockInner]}>
            {failure ? (
              <View style={[styles.notice, { flexDirection: row }]} accessibilityRole="alert">
                <View style={styles.messageIcon}>
                  <CircleAlert color={colors.onDangerSoft} size={size.iconSmall} strokeWidth={size.stroke} />
                </View>
                <Txt role="label" color="onDangerSoft" style={styles.messageText}>
                  {failure === 'rateLimited' ? s.suggest.rateLimited : s.suggest.failed}
                </Txt>
              </View>
            ) : null}
            <Button label={s.suggest.submit} onPress={() => void submit()} loading={sending} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

// Space between the edge of a pill field and the text inside it. Labels, hints
// and errors use the same inset, so everything in a field lines up.
const FIELD_INSET = space.xl;

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.background,
  },
  flex: {
    flex: 1,
  },
  column: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
  },
  bar: {
    alignItems: 'center',
    paddingHorizontal: space.sm,
    paddingVertical: space.xs,
  },
  page: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
    gap: space.xxl,
  },
  // The pale-blue block: the icon square on top, the title and one sentence under it.
  intro: {
    backgroundColor: c.accent,
    borderRadius: radius.sheet,
    padding: space.xl,
    gap: space.lg,
  },
  introIcon: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.md,
    backgroundColor: c.signal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  introWords: {
    gap: space.xs,
  },
  // The questions sit on one white card, so the grey pill fields read clearly.
  fields: {
    gap: space.xl,
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
    paddingVertical: space.xl,
    boxShadow: elevation.card,
  },
  field: {
    gap: space.sm,
  },
  labelRow: {
    alignItems: 'baseline',
    gap: space.sm,
    paddingHorizontal: FIELD_INSET,
  },
  labelText: {
    flex: 1,
  },
  // What sits under a field: the hint or the error.
  under: {
    paddingHorizontal: FIELD_INSET,
  },
  // A grey pill, as tall as the button. No outline at rest: the edge has the
  // field's own colour and turns signal blue on focus, red on an error, so nothing moves.
  input: {
    ...typeScale.body,
    minHeight: size.button,
    backgroundColor: c.surfaceTint,
    borderRadius: radius.pill,
    borderWidth: size.lineBold,
    borderColor: c.surfaceTint,
    color: c.text,
    paddingHorizontal: FIELD_INSET - size.lineBold,
    paddingVertical: space.md,
  },
  inputFocused: {
    borderColor: c.signal,
  },
  inputError: {
    borderColor: c.danger,
  },
  // Several lines do not fit a pill, so the note is a block with the card radius.
  inputMultiline: {
    minHeight: size.tile,
    borderRadius: radius.lg,
    paddingTop: space.lg,
    textAlignVertical: 'top',
  },
  ltr: {
    writingDirection: 'ltr',
  },
  message: {
    alignItems: 'flex-start',
    gap: space.xs,
  },
  // Lines the small icon up with the first line of the message.
  messageIcon: {
    paddingTop: space.xxs,
  },
  messageText: {
    flex: 1,
  },
  picker: {
    alignItems: 'center',
    // The two buttons inside bring their own padding.
    paddingVertical: space.none,
    paddingHorizontal: space.none,
  },
  pickerMain: {
    flex: 1,
    minWidth: 0,
    minHeight: size.button - size.lineBold * 2,
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: FIELD_INSET - size.lineBold,
  },
  pickerText: {
    flex: 1,
  },
  pickerClear: {
    width: size.button,
    height: size.button - size.lineBold * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The choices: a grey block inside the white card, a white search pill inset at its top.
  panel: {
    borderRadius: radius.lg,
    backgroundColor: c.surfaceTint,
    overflow: 'hidden',
    paddingBottom: space.sm,
  },
  panelSearch: {
    alignItems: 'center',
    gap: space.sm,
    minHeight: size.touch,
    margin: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
  },
  panelInput: {
    ...typeScale.body,
    flex: 1,
    minWidth: 0,
    minHeight: size.touch,
    color: c.text,
    paddingVertical: space.none,
  },
  panelEmpty: {
    paddingHorizontal: FIELD_INSET,
    paddingVertical: space.md,
  },
  option: {
    minHeight: size.touch,
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: FIELD_INSET,
    paddingVertical: space.xs,
  },
  optionPressed: {
    backgroundColor: c.surfaceTintStrong,
  },
  optionText: {
    flex: 1,
    minWidth: 0,
  },
  // Lined up with the labels inside the white card above it.
  privacy: {
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: space.md + FIELD_INSET,
    // Sits closer to the form than the form's blocks sit to each other.
    marginTop: -space.sm,
  },
  dock: {
    backgroundColor: c.background,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
  },
  dockInner: {
    gap: space.sm,
  },
  notice: {
    alignItems: 'flex-start',
    gap: space.sm,
    backgroundColor: c.dangerSoft,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
}));
