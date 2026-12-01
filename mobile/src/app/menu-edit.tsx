import { useRouter } from 'expo-router';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Plus,
  Store,
  Trash2,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  api,
  ApiError,
  MAX_OFFERINGS,
  type Offering,
  type OfferingInput,
  type OfferingKind,
  type PriceCurrency,
  type PriceUnit,
} from '@/api';
import { Button } from '@/components/Button';
import { Field, Notice, useInputStyle } from '@/components/Field';
import { IconButton } from '@/components/IconButton';
import { Skeleton } from '@/components/Skeleton';
import { StateView } from '@/components/StateView';
import { Txt } from '@/components/Txt';
import { useI18n } from '@/i18n';
import type { Strings } from '@/i18n/en';
import { requireSignIn, useAuth } from '@/lib/auth';
import { elevation, makeStyles, opacity, radius, size, space, useTheme } from '@/theme';

/** One row being edited. `key` stays the same while the row moves; `id` is the saved offering's. */
interface Draft {
  key: string;
  id: string | null;
  name: string;
  price: string;
  section: string;
  description: string;
  unit: PriceUnit;
  currency: PriceCurrency;
  /** Section and description are folded away until the owner opens them. */
  more: boolean;
}

type Load = { status: 'loading' } | { status: 'none' } | { status: 'error' } | { status: 'ready' };

const NAME_MAX = 80;
const SECTION_MAX = 40;
const DESCRIPTION_MAX = 200;
const UNITS: PriceUnit[] = ['item', 'job', 'hour', 'visit', 'month'];

let nextKey = 1;
const newKey = () => `row-${nextKey++}`;

function toDraft(offering: Offering): Draft {
  return {
    key: newKey(),
    id: offering.id,
    name: offering.name,
    price: offering.price_amount !== null ? String(offering.price_amount) : '',
    section: offering.section ?? '',
    description: offering.description ?? '',
    unit: offering.price_unit ?? (offering.kind === 'service' ? 'job' : 'item'),
    currency: offering.price_currency,
    more: false,
  };
}

function emptyDraft(kind: OfferingKind, section: string): Draft {
  return {
    key: newKey(),
    id: null,
    name: '',
    price: '',
    // A new row joins the section of the row above it, the way menus are written.
    section,
    description: '',
    unit: kind === 'service' ? 'job' : 'item',
    currency: 'USD',
    more: false,
  };
}

/** "4", "4.5", "4,5" -> 4.5; empty -> null; anything else -> NaN. */
function parsePrice(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!cleaned) return null;
  return /^\d+(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

function errorText(error: unknown, s: Strings) {
  const e = s.business.errors;
  if (!(error instanceof ApiError)) return e.failed;
  if (error.status === 0) return e.offline;
  if (error.status === 401) return e.signedOut;
  if (error.status === 422) return e.invalid;
  if (error.status === 429) return e.rateLimited;
  return e.failed;
}

/**
 * "Menu & prices", opened from My business (docs/RAG.md, API.md "Menu and services").
 * Made so an owner is never overwhelmed: each row is just a name and a price, with the
 * section and a short description folded under "More". Rows move up and down and are
 * deleted with one tap; Save sends the whole list once (PUT /me/provider/offerings).
 * What is saved here is what customers see on the profile and what Jarak AI searches.
 */
export default function MenuEditScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { s, f, row, rtl } = useI18n();
  const styles = useStyles();
  const inputStyle = useInputStyle();
  const auth = useAuth();
  const signedIn = auth.status === 'signedIn';
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [kind, setKind] = useState<OfferingKind>('item');
  const [rows, setRows] = useState<Draft[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/my-business'));

  useEffect(() => {
    if (!signedIn) return undefined;
    let current = true;
    api
      .getMyOfferings()
      .then(({ items }) => {
        if (!current) return;
        setRows(items.map(toDraft));
        if (items.length > 0 && items.every((item) => item.kind === 'service')) setKind('service');
        setLoad({ status: 'ready' });
      })
      .catch((error: unknown) => {
        if (!current) return;
        setLoad({ status: error instanceof ApiError && error.status === 404 ? 'none' : 'error' });
      });
    return () => {
      current = false;
    };
  }, [signedIn, attempt]);

  const change = (key: string, patch: Partial<Draft>) => {
    setRows((all) => all.map((d) => (d.key === key ? { ...d, ...patch } : d)));
    setDirty(true);
    setMessage(null);
  };
  const move = (index: number, by: -1 | 1) => {
    setRows((all) => {
      const next = [...all];
      const [taken] = next.splice(index, 1);
      next.splice(index + by, 0, taken);
      return next;
    });
    setDirty(true);
  };
  const remove = (key: string) => {
    setRows((all) => all.filter((d) => d.key !== key));
    setDirty(true);
  };
  const add = () => {
    setRows((all) => [...all, emptyDraft(kind, all[all.length - 1]?.section ?? '')]);
    setDirty(true);
  };

  // Problems are shown on the row, and Save waits until there are none.
  const problemOf = (d: Draft): string | null => {
    if (!d.name.trim()) return s.menuEdit.nameNeeded;
    if (Number.isNaN(parsePrice(d.price) ?? 0)) return s.menuEdit.priceInvalid;
    if ((parsePrice(d.price) ?? 1) <= 0) return s.menuEdit.priceInvalid;
    return null;
  };
  const problems = rows.map(problemOf);
  const blocked = problems.some(Boolean);

  const save = async () => {
    if (blocked) {
      setMessage({ tone: 'error', text: s.menuEdit.fixRows });
      return;
    }
    setBusy(true);
    setMessage(null);
    const items: OfferingInput[] = rows.map((d) => {
      const price = parsePrice(d.price);
      return {
        id: d.id,
        kind,
        name: d.name.trim(),
        section: d.section.trim() || null,
        description: d.description.trim() || null,
        price_amount: price,
        price_unit: price === null ? null : d.unit,
        price_currency: d.currency,
      };
    });
    try {
      const saved = await api.putMyOfferings(items);
      setRows(saved.items.map(toDraft));
      setDirty(false);
      setMessage({ tone: 'success', text: s.menuEdit.saved });
      AccessibilityInfo.announceForAccessibility(s.menuEdit.saved);
    } catch (error) {
      setMessage({ tone: 'error', text: errorText(error, s) });
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (auth.status === 'signedOut') {
    body = (
      <StateView
        icon={Store}
        title={s.menuEdit.title}
        body={s.business.signInBody}
        actionLabel={s.account.signIn}
        onAction={() => requireSignIn()}
      />
    );
  } else if (load.status === 'none') {
    body = (
      <StateView
        icon={Store}
        title={s.join.noneTitle}
        body={s.join.noneBody}
        actionLabel={s.join.noneAction}
        onAction={() => router.replace('/join')}
      />
    );
  } else if (load.status === 'error') {
    body = (
      <StateView
        icon={WifiOff}
        title={s.business.errorTitle}
        body={s.account.errorBody}
        actionLabel={s.common.tryAgain}
        onAction={() => {
          setLoad({ status: 'loading' });
          setAttempt((n) => n + 1);
        }}
      />
    );
  } else if (load.status === 'loading' || !signedIn) {
    body = (
      <View style={styles.loading} accessible accessibilityLabel={s.menuEdit.title}>
        <Skeleton height={space.huge * 2} round={radius.lg} />
        <Skeleton height={space.huge * 2} round={radius.lg} />
      </View>
    );
  }

  const kindChip = (value: OfferingKind, label: string) => (
    <Pressable
      key={value}
      accessibilityRole="radio"
      accessibilityState={{ selected: kind === value }}
      onPress={() => {
        setKind(value);
        setDirty(true);
      }}
      style={[styles.chip, kind === value ? styles.chipOn : null]}
    >
      <Txt role="bodyStrong" color={kind === value ? 'onPrimary' : 'text'}>
        {label}
      </Txt>
    </Pressable>
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={[styles.column, styles.bar, { flexDirection: row }]}>
        <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        <Txt role="headline" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
          {s.menuEdit.title}
        </Txt>
      </View>
      {body ? (
        <View style={styles.column}>{body}</View>
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + space.huge * 2 }}
          >
            <View style={[styles.column, styles.page]}>
              <View style={[styles.intro, { flexDirection: row }]}>
                <View style={styles.introIcon}>
                  <UtensilsCrossed color={colors.onSignature} size={size.icon} strokeWidth={size.stroke} />
                </View>
                <Txt style={styles.flex}>{s.menuEdit.intro}</Txt>
              </View>

              <View style={[styles.chips, { flexDirection: row }]} accessibilityRole="radiogroup">
                {kindChip('item', s.menuEdit.kindItems)}
                {kindChip('service', s.menuEdit.kindServices)}
              </View>

              {rows.length === 0 ? (
                <Txt role="bodyLarge" color="textMuted" style={styles.empty}>
                  {kind === 'service' ? s.menuEdit.emptyServices : s.menuEdit.emptyItems}
                </Txt>
              ) : null}

              {rows.map((d, index) => {
                const problem = problems[index];
                return (
                  <View key={d.key} style={styles.card}>
                    <View style={[styles.cardHead, { flexDirection: row }]}>
                      <Txt role="label" color="textMuted" style={styles.flex}>
                        {f(s.menuEdit.rowLabel, { n: index + 1 })}
                      </Txt>
                      {index > 0 ? (
                        <IconButton
                          icon={ArrowUp}
                          label={f(s.menuEdit.moveUp, { name: d.name || String(index + 1) })}
                          onPress={() => move(index, -1)}
                        />
                      ) : null}
                      {index < rows.length - 1 ? (
                        <IconButton
                          icon={ArrowDown}
                          label={f(s.menuEdit.moveDown, { name: d.name || String(index + 1) })}
                          onPress={() => move(index, 1)}
                        />
                      ) : null}
                      <IconButton
                        icon={Trash2}
                        label={f(s.menuEdit.remove, { name: d.name || String(index + 1) })}
                        onPress={() => remove(d.key)}
                        color={colors.danger}
                      />
                    </View>
                    <View style={[styles.pair, { flexDirection: row }]}>
                      <Field label={s.menuEdit.name} error={d.name.trim() ? null : problem} style={styles.nameField}>
                        <TextInput
                          value={d.name}
                          onChangeText={(name) => change(d.key, { name })}
                          onFocus={() => setFocus(`${d.key}:name`)}
                          onBlur={() => setFocus(null)}
                          placeholder={kind === 'service' ? s.menuEdit.servicePlaceholder : s.menuEdit.itemPlaceholder}
                          placeholderTextColor={colors.textSubtle}
                          accessibilityLabel={s.menuEdit.name}
                          maxLength={NAME_MAX}
                          selectionColor={colors.signal}
                          style={inputStyle(focus === `${d.key}:name`)}
                        />
                      </Field>
                      <Field
                        label={d.currency === 'USD' ? s.menuEdit.priceUsd : s.menuEdit.priceLbp}
                        error={d.name.trim() ? problem : null}
                        style={styles.priceField}
                      >
                        <TextInput
                          value={d.price}
                          onChangeText={(price) => change(d.key, { price })}
                          onFocus={() => setFocus(`${d.key}:price`)}
                          onBlur={() => setFocus(null)}
                          keyboardType="decimal-pad"
                          placeholder="0"
                          placeholderTextColor={colors.textSubtle}
                          accessibilityLabel={s.menuEdit.priceUsd}
                          selectionColor={colors.signal}
                          style={inputStyle(focus === `${d.key}:price`)}
                        />
                      </Field>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: d.more }}
                      onPress={() => change(d.key, { more: !d.more })}
                      style={({ pressed }) => [styles.more, { flexDirection: row }, pressed ? styles.pressed : null]}
                    >
                      <Txt role="label" color="primary">
                        {d.more ? s.menuEdit.less : s.menuEdit.more}
                      </Txt>
                      <ChevronDown
                        color={colors.primary}
                        size={size.iconSmall}
                        strokeWidth={size.lineBold}
                        style={d.more ? styles.flip : null}
                      />
                    </Pressable>

                    {d.more ? (
                      <View style={styles.moreBody}>
                        <Field label={s.menuEdit.section} optional hint={s.menuEdit.sectionHint}>
                          <TextInput
                            value={d.section}
                            onChangeText={(section) => change(d.key, { section })}
                            onFocus={() => setFocus(`${d.key}:section`)}
                            onBlur={() => setFocus(null)}
                            placeholder={s.menuEdit.sectionPlaceholder}
                            placeholderTextColor={colors.textSubtle}
                            accessibilityLabel={s.menuEdit.section}
                            maxLength={SECTION_MAX}
                            selectionColor={colors.signal}
                            style={inputStyle(focus === `${d.key}:section`)}
                          />
                        </Field>
                        <Field
                          label={s.menuEdit.description}
                          optional
                          aside={`${d.description.length} / ${DESCRIPTION_MAX}`}
                        >
                          <TextInput
                            value={d.description}
                            onChangeText={(description) => change(d.key, { description })}
                            onFocus={() => setFocus(`${d.key}:description`)}
                            onBlur={() => setFocus(null)}
                            placeholder={s.menuEdit.descriptionPlaceholder}
                            placeholderTextColor={colors.textSubtle}
                            accessibilityLabel={s.menuEdit.description}
                            maxLength={DESCRIPTION_MAX}
                            selectionColor={colors.signal}
                            style={inputStyle(focus === `${d.key}:description`)}
                          />
                        </Field>
                        {parsePrice(d.price) !== null ? (
                          <View style={styles.unitBlock}>
                            <Txt role="bodyStrong">{s.menuEdit.unit}</Txt>
                            <View style={[styles.chips, { flexDirection: row }]} accessibilityRole="radiogroup">
                              {UNITS.map((unit) => (
                                <Pressable
                                  key={unit}
                                  accessibilityRole="radio"
                                  accessibilityState={{ selected: d.unit === unit }}
                                  onPress={() => change(d.key, { unit })}
                                  style={[styles.chip, d.unit === unit ? styles.chipOn : null]}
                                >
                                  <Txt role="label" color={d.unit === unit ? 'onPrimary' : 'text'}>
                                    {s.menuEdit.units[unit]}
                                  </Txt>
                                </Pressable>
                              ))}
                            </View>
                            <View style={[styles.chips, { flexDirection: row }]} accessibilityRole="radiogroup">
                              {(['USD', 'LBP'] as const).map((currency) => (
                                <Pressable
                                  key={currency}
                                  accessibilityRole="radio"
                                  accessibilityState={{ selected: d.currency === currency }}
                                  onPress={() => change(d.key, { currency })}
                                  style={[styles.chip, d.currency === currency ? styles.chipOn : null]}
                                >
                                  <Txt role="label" color={d.currency === currency ? 'onPrimary' : 'text'}>
                                    {currency === 'USD' ? s.menuEdit.usd : s.menuEdit.lbp}
                                  </Txt>
                                </Pressable>
                              ))}
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                );
              })}

              {rows.length < MAX_OFFERINGS ? (
                <Button
                  label={kind === 'service' ? s.menuEdit.addService : s.menuEdit.addItem}
                  icon={Plus}
                  variant="tonal"
                  large
                  onPress={add}
                />
              ) : (
                <Notice tone="info">{f(s.menuEdit.full, { n: MAX_OFFERINGS })}</Notice>
              )}
              {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
              <Button
                label={s.menuEdit.save}
                large
                loading={busy}
                disabled={!dirty}
                onPress={() => void save()}
              />
              <Txt role="label" color="textMuted">
                {s.menuEdit.footnote}
              </Txt>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.background,
  },
  flex: {
    flex: 1,
    minWidth: 0,
  },
  column: {
    width: '100%',
    maxWidth: size.maxContent,
    alignSelf: 'center',
  },
  bar: {
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingTop: space.xs,
    paddingBottom: space.sm,
  },
  page: {
    paddingHorizontal: space.lg,
    gap: space.lg,
  },
  loading: {
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  // The warm amber note on top: what this list is for, in one breath.
  intro: {
    alignItems: 'center',
    gap: space.md,
    backgroundColor: c.signatureSoft,
    borderRadius: radius.lg,
    padding: space.lg,
  },
  introIcon: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.pill,
    backgroundColor: c.signature,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: {
    flexWrap: 'wrap',
    gap: space.sm,
  },
  chip: {
    minHeight: size.touch,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: c.surface,
    borderWidth: size.hairline,
    borderColor: c.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  empty: {
    paddingVertical: space.md,
  },
  // One white card per row, with the one soft shadow.
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.md,
    boxShadow: elevation.card,
  },
  cardHead: {
    alignItems: 'center',
    gap: space.xxs,
    marginTop: -space.sm,
  },
  pair: {
    gap: space.md,
    alignItems: 'flex-start',
  },
  nameField: {
    flex: 2,
    minWidth: 0,
  },
  priceField: {
    flex: 1,
    minWidth: 0,
  },
  more: {
    alignItems: 'center',
    gap: space.xs,
    minHeight: size.touch,
  },
  pressed: {
    opacity: opacity.pressed,
  },
  flip: {
    transform: [{ rotate: '180deg' }],
  },
  moreBody: {
    gap: space.md,
  },
  unitBlock: {
    gap: space.sm,
  },
}));
