import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  Flag,
  Heart,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Plus,
  Share2,
  Star,
  Store,
  Users,
  UserX,
  WifiOff,
  X,
} from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, type ContactEventType, type OpeningHours, type ProviderDetail } from '@/api';
import {
  AvailableTag,
  FeaturedTag,
  FoundingBadge,
  NotVerifiedBadge,
  SponsoredTag,
  VerifiedBadge,
} from '@/components/Badges';
import { Button } from '@/components/Button';
import { AddPhoneSheet } from '@/components/AddPhoneSheet';
import { CategoryIcon } from '@/components/CategoryIcon';
import { ClaimSheet } from '@/components/ClaimSheet';
import { FadeUp } from '@/components/FadeUp';
import { IconButton } from '@/components/IconButton';
import { MenuSection } from '@/components/MenuSection';
import { OfferBlock } from '@/components/OfferBlock';
import { OpenStatus } from '@/components/OpenStatus';
import { Photo } from '@/components/Photo';
import { ProviderReviews } from '@/components/ProviderReviews';
import { ReportSheet } from '@/components/ReportSheet';
import { ShareProfile } from '@/components/ShareProfile';
import { Sheet } from '@/components/Sheet';
import { SignalRings } from '@/components/SignalRings';
import { Skeleton } from '@/components/Skeleton';
import { StateView } from '@/components/StateView';
import { StoryRing } from '@/components/StoryRing';
import { Txt } from '@/components/Txt';
import { useI18n } from '@/i18n';
import { directionsUrl, telUrl, whatsappNumber, whatsappUrl } from '@/lib/links';
import { phoneInText } from '@/lib/phone';
import { homeGroups, useCategories, type CategoryNode } from '@/lib/categories';
import { useFavourites } from '@/lib/favourites';
import { DAY_KEYS, dayKeyOf, to12Hour } from '@/lib/hours';
import { isAllowedImage } from '@/lib/imageHosts';
import { useLocation } from '@/lib/location';
import { requireSignIn, useAuth } from '@/lib/auth';
import { useAsync } from '@/lib/useAsync';
import { elevation, hueAt, makeStyles, motion, opacity, radius, size, space, useTheme } from '@/theme';

/**
 * The photos the header can really show. A link from anywhere but our own storage is never
 * loaded (src/lib/imageHosts.ts), so it would only draw an empty block: such a profile gets
 * the ink header instead.
 */
function shownPhotos(provider: ProviderDetail): string[] {
  return provider.photos.filter((uri) => isAllowedImage(uri));
}

function galleryHeightFor(width: number, hasPhotos: boolean): number {
  return Math.round(width * (hasPhotos ? size.galleryRatio : size.profileInkRatio));
}

/**
 * The hue of a provider's category group, the same one Home gives that group: its place among
 * Home's eight groups, or else its place in the full list. A category takes its group's hue.
 */
function groupHueIndex(tree: CategoryNode[], categoryId: number): number {
  const group = tree.find((node) => node.id === categoryId || node.children.some((child) => child.id === categoryId));
  if (!group) return 0;
  const onHome = homeGroups(tree).findIndex((node) => node.id === group.id);
  return onHome >= 0 ? onHome : tree.indexOf(group);
}

/**
 * No photos: a dark ink header with Haddak's signal rings spreading from the category's
 * icon, on a square in its group's hue (like the tiles on Home), instead of an empty grey block.
 */
function InkHeader({ provider, width, topInset }: { provider: ProviderDetail; width: number; topInset: number }) {
  const { colors } = useTheme();
  const { s } = useI18n();
  const styles = useStyles();
  const categories = useCategories();
  const height = galleryHeightFor(width, false);
  const hue = hueAt(groupHueIndex(categories.tree, provider.category.id));
  // The part not covered by the rising sheet, below the status bar: the icon sits in its middle.
  const visible = height - size.sheetOverlap - topInset;

  return (
    <View
      style={[styles.inkHeader, { width, height, paddingTop: topInset }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={s.provider.noPhoto}
    >
      <View style={[styles.inkCentre, { height: visible }]}>
        <SignalRings pulse size={size.profileRings} color={colors.heroLine} style={styles.inkRings} />
        <View style={[styles.hueSquare, { backgroundColor: hue }]}>
          <CategoryIcon icon={provider.category.icon} color={colors.onPrimary} size={size.hueIcon} />
        </View>
      </View>
    </View>
  );
}

function Gallery({ provider, width, topInset }: { provider: ProviderDetail; width: number; topInset: number }) {
  const { s, f, start, row, rtl } = useI18n();
  const styles = useStyles();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const photos = shownPhotos(provider);
  const height = galleryHeightFor(width, photos.length > 0);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(event.nativeEvent.contentOffset.x / width);
    // In Arabic the first photo is the rightmost page, so pages count from the end.
    const next = rtl ? photos.length - 1 - page : page;
    if (next !== index) setIndex(next);
  };

  if (photos.length === 0) return <InkHeader provider={provider} width={width} topInset={topInset} />;

  return (
    <View style={{ width, height }}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        // In Arabic the photos run from the right and you swipe right for the next one,
        // so the gallery opens scrolled to that end (as the updates row on Home does).
        contentContainerStyle={{ flexDirection: row }}
        onContentSizeChange={() => {
          if (rtl) scroller.current?.scrollToEnd({ animated: false });
        }}
      >
        {photos.map((uri, i) => (
          <Photo
            key={uri}
            uri={uri}
            fallbackIcon={provider.category.icon} categoryId={provider.category.id}
            fallbackIconSize={space.huge}
            label={f(s.provider.photo, { i: i + 1, n: photos.length })}
            style={{ width, height }}
          />
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View style={[styles.counter, start(space.lg)]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Txt role="caption" color="onScrim" ltr>
            {index + 1} / {photos.length}
          </Txt>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The week from Monday to Sunday, with today marked and the open / closed status
 * beside the title. A day with a break shows its periods one under the other.
 */
function OpeningHoursSection({ hours, open }: { hours: OpeningHours; open: boolean | null }) {
  const { s, f, row, alignStart } = useI18n();
  const styles = useStyles();
  // Read the clock once, when the section first shows.
  const [today] = useState(() => dayKeyOf(new Date()));
  const alignEnd = alignStart === 'flex-start' ? 'flex-end' : 'flex-start';

  // "15:00" -> "3:00 PM", or "3:00 م" in Arabic.
  const clock = (time: string) => {
    const { h, mm, pm } = to12Hour(time);
    return f(s.hours.time, { h, mm, period: pm ? s.hours.pm : s.hours.am });
  };

  return (
    <View style={styles.section}>
      <View style={[styles.hoursHead, { flexDirection: row }]}>
        <Txt role="headline" accessibilityRole="header" style={styles.sectionTitle}>
          {s.hours.title}
        </Txt>
        <OpenStatus open={open} role="data" />
      </View>

      <View>
        {DAY_KEYS.map((day) => {
          const ranges = hours[day] ?? [];
          const isToday = day === today;
          const spoken = [
            s.hours.days[day],
            isToday ? s.hours.today : null,
            ranges.length === 0
              ? s.hours.closedDay
              : ranges
                  .map(([from, to]) => f(s.hours.range, { open: clock(from), close: clock(to) }))
                  .join(', '),
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <View
              key={day}
              accessible
              accessibilityLabel={spoken}
              style={[styles.hoursRow, { flexDirection: row }, isToday ? styles.hoursToday : null]}
            >
              <View style={[styles.hoursDay, { flexDirection: row }]}>
                <Txt role={isToday ? 'bodyStrong' : 'body'}>{s.hours.days[day]}</Txt>
                {isToday ? (
                  <View style={styles.todayTag}>
                    <Txt role="badge" color="onAccent">
                      {s.hours.today}
                    </Txt>
                  </View>
                ) : null}
              </View>
              <View style={{ alignItems: alignEnd }}>
                {ranges.length === 0 ? (
                  <Txt role="data" color="textMuted">
                    {s.hours.closedDay}
                  </Txt>
                ) : (
                  // Each time is its own piece of text in a row that follows the reading
                  // direction, so in Arabic the opening time is on the right, as it is read.
                  ranges.map(([from, to]) => (
                    <View key={from} style={[styles.hoursRange, { flexDirection: row }]}>
                      <Txt role={isToday ? 'bodyStrong' : 'data'}>{clock(from)}</Txt>
                      <Txt role="data" color="textMuted">
                        –
                      </Txt>
                      <Txt role={isToday ? 'bodyStrong' : 'data'}>{clock(to)}</Txt>
                    </View>
                  ))
                )}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default function ProviderScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { colors, dark } = useTheme();
  const { s, f, row, rtl, mirror, plural, categoryName, distance } = useI18n();
  const styles = useStyles();
  // `claim`: a code from a claim poster's link (haddak://p/<slug>?claim=<code>), see p/[slug].tsx.
  const { id, claim: claimCodeParam } = useLocalSearchParams<{ id: string; claim?: string }>();
  const { coords, status: locationStatus } = useLocation();
  const [notice, setNotice] = useState<string | null>(null);
  const auth = useAuth();
  // What the Follow pill shows right after a tap, before the server has answered.
  // Tied to the loaded profile object, so a reload brings back the server's numbers.
  const [followView, setFollowView] = useState<{
    base: ProviderDetail;
    following: boolean;
    count: number;
  } | null>(null);
  const [followBusy, setFollowBusy] = useState(false);
  // The rating after the user wrote or deleted a review, fetched quietly (no skeleton).
  // Tied to the loaded profile object like the Follow pill, so a reload starts clean.
  const [rated, setRated] = useState<{
    base: ProviderDetail;
    avg_rating: number;
    review_count: number;
  } | null>(null);
  // 'remove': the report sheet with "This is my business and I want it removed" already chosen.
  // 'phone': "Know their number? Add it" (B38).
  const [sheet, setSheet] = useState<'share' | 'report' | 'remove' | 'claim' | 'phone' | null>(null);
  // The poster's claim code opens the claim sheet once, by itself.
  const [codeOffered, setCodeOffered] = useState(false);
  const favourites = useFavourites();
  const saved = favourites.isFavourite(id);
  // Scale of the heart; kept in state so the same value lives for the whole screen.
  const [pulse] = useState(() => new Animated.Value(1));
  // How far the page is scrolled; drives the solid bar behind the top controls.
  const [scrollY] = useState(() => new Animated.Value(0));
  // True once the white bar is solid: the status bar then turns dark to stay readable.
  const [barSolid, setBarSolid] = useState(false);

  // Same origin as the search (the device position, or Haret Hreik), so distances agree.
  const from = locationStatus === 'locating' ? undefined : coords;
  const load = useAsync(() => api.getProvider(id, from), [id, from?.lat, from?.lng]);
  const provider = load.data;
  const providerId = provider?.id;

  // Count one profile view per visit. Counting must never get in the user's way.
  useEffect(() => {
    if (providerId) api.logContactEvent(providerId, 'view').catch(() => undefined);
  }, [providerId]);

  const width = Math.min(window.width, size.maxContent);
  const galleryHeight = galleryHeightFor(width, provider ? shownPhotos(provider).length > 0 : true);
  // The bar covers the status bar area and the row of round buttons.
  const barHeight = insets.top + space.sm * 2 + size.touch;
  // Fully solid when the white sheet's top edge reaches the bottom of the bar.
  const barFadeEnd = Math.max(space.xxl, galleryHeight - size.sheetOverlap - barHeight);

  // The controls and the status bar change with the white bar: follow the scroll.
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => {
      // React skips the render when the value did not change.
      setBarSolid(value >= barFadeEnd - space.sm);
    });
    return () => scrollY.removeListener(id);
  }, [scrollY, barFadeEnd]);

  const BackIcon = rtl ? ArrowRight : ArrowLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  const contact = async (type: Exclude<ContactEventType, 'view'>, target: ProviderDetail) => {
    // An OpenStreetMap listing may have no number; its buttons are hidden then.
    const phone = target.phone;
    if (!phone) return;
    const chatNumber = whatsappNumber(phone, target.whatsapp);
    if (type === 'whatsapp' && !chatNumber) return; // its button is hidden for landlines
    api.logContactEvent(target.id, type).catch(() => undefined);
    const url =
      type === 'whatsapp' && chatNumber ? whatsappUrl(chatNumber, s.provider.greeting) : telUrl(phone);
    try {
      await Linking.openURL(url);
      setNotice(null);
    } catch {
      setNotice(
        type === 'whatsapp'
          ? s.provider.whatsappFailed
          : f(s.provider.callFailed, { phone: phoneInText(phone) }),
      );
    }
  };

  // Opens the phone's maps app with the route to the provider.
  const directions = async (target: ProviderDetail) => {
    try {
      await Linking.openURL(directionsUrl(target.lat, target.lng));
      setNotice(null);
    } catch {
      setNotice(s.provider.directionsFailed);
    }
  };

  // Claiming needs an account: signed out, sign-in opens first and the sheet opens after it.
  const claim = () => {
    if (requireSignIn(() => setSheet('claim'))) setSheet('claim');
  };

  // Opened from a claim poster while signed in: the claim sheet is open at once,
  // with the code filled in. Signed out, the claim card's button signs in first
  // and the sheet still gets the code.
  const codeSheetOpen =
    Boolean(claimCodeParam) && !codeOffered && auth.status === 'signedIn' && provider?.claimed === false;

  // OpenStreetMap's licence asks for attribution; the line links to its copyright page.
  const openOsmCopyright = () => {
    Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => undefined);
  };

  // After a review was written, changed or deleted: the new average and count.
  const refreshRating = (base: ProviderDetail) => {
    api
      .getProvider(base.id, from)
      .then((fresh) =>
        setRated({ base, avg_rating: fresh.avg_rating, review_count: fresh.review_count }),
      )
      .catch(() => undefined);
  };

  const openStories = (target: ProviderDetail) =>
    router.push({ pathname: '/stories/[providerId]', params: { providerId: target.id, from: 'profile' } });

  // Following needs an account. Signed out, sign-in opens first and the follow
  // happens when it closes; then the profile reloads with the real count.
  // Signed in, the pill and the count change at once and go back if the request fails.
  const follow = async (target: ProviderDetail, following: boolean, count: number) => {
    if (
      !requireSignIn(() => {
        api
          .followProvider(target.id)
          .then(() => {
            AccessibilityInfo.announceForAccessibility(s.follow.following);
            load.reload();
          })
          .catch(() => setNotice(s.follow.failed));
      })
    ) {
      return;
    }
    if (followBusy) return;
    const next = !following;
    setFollowView({ base: target, following: next, count: Math.max(0, count + (next ? 1 : -1)) });
    setFollowBusy(true);
    setNotice(null);
    try {
      if (next) await api.followProvider(target.id);
      else await api.unfollowProvider(target.id);
      AccessibilityInfo.announceForAccessibility(next ? s.follow.following : s.follow.follow);
    } catch {
      setFollowView({ base: target, following, count });
      setNotice(s.follow.failed);
    } finally {
      setFollowBusy(false);
    }
  };

  // Saves or removes the provider on this phone, with a short pulse and a spoken confirmation.
  const toggleSaved = (target: ProviderDetail) => {
    const nowSaved = favourites.toggle(target);
    AccessibilityInfo.announceForAccessibility(nowSaved ? s.saved.added : s.saved.removed);
    const native = Platform.OS !== 'web';
    Animated.sequence([
      Animated.timing(pulse, { toValue: 1.2, duration: motion.fast, useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 1, duration: motion.fast, useNativeDriver: native }),
    ]).start();
  };

  if (load.status !== 'ready' || !provider) {
    const notFound = load.status === 'error' && load.error.status === 404;
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={[styles.plainBar, { flexDirection: row }]}>
          <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} />
        </View>
        {load.status === 'loading' ? (
          <View style={[styles.column, styles.loading]} accessible accessibilityLabel={s.provider.loading}>
            <Skeleton height={galleryHeight} round={radius.lg} />
            <Skeleton width="40%" height={space.lg} />
            <Skeleton width="70%" height={space.xxxl} />
            <Skeleton height={space.huge + space.xxl} round={radius.lg} />
            <Skeleton height={space.lg} />
            <Skeleton width="85%" height={space.lg} />
          </View>
        ) : notFound ? (
          <View style={styles.column}>
            <StateView
              icon={UserX}
              title={s.provider.notFoundTitle}
              body={s.provider.notFoundBody}
              actionLabel={s.provider.notFoundAction}
              onAction={() => router.replace('/')}
            />
          </View>
        ) : (
          <View style={styles.column}>
            <StateView
              alert
              icon={WifiOff}
              title={s.provider.errorTitle}
              body={s.provider.errorBody}
              actionLabel={s.common.tryAgain}
              onAction={load.reload}
            />
          </View>
        )}
      </View>
    );
  }

  // The profile as shown: the loaded one, with a fresher rating after a review.
  const shown: ProviderDetail =
    rated && rated.base === provider
      ? { ...provider, avg_rating: rated.avg_rating, review_count: rated.review_count }
      : provider;
  // Shown only when the provider chose to, and only when there is something to say.
  const shownContacts = provider.contacts_this_month ?? 0;
  const pending = followView && followView.base === provider ? followView : null;
  // Signed out (for example after signing out elsewhere), nobody is "following".
  const isFollowing = auth.status === 'signedIn' && (pending?.following ?? provider.is_following);
  const followerCount = pending?.count ?? provider.follower_count;
  // The header is dark (a photo or the ink block), so the round controls on it are see-through
  // white on ink, or the usual scrim on a photo. Once the white bar is solid they turn to plain
  // ink icons on it.
  const onInk = shownPhotos(provider).length === 0;
  const controlTone = barSolid ? 'plain' : 'scrim';
  const controlStyle = !barSolid && onInk ? styles.inkControl : null;
  // A saved heart is filled blue: the lighter blue on the dark header, the deeper one on white.
  const savedColor = barSolid ? colors.signal : colors.signalOnInk;
  const hasMarks =
    provider.founding_member || provider.available_now || provider.sponsored || provider.featured;
  // The cards under the sheet fade up one after another, in reading order.
  let order = 0;
  const nextOrder = () => order++;

  return (
    <View style={styles.screen}>
      <StatusBar style={dark || !barSolid ? 'light' : 'dark'} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxxl }}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: false,
        })}
      >
        <View style={styles.column}>
          <Gallery provider={provider} width={width} topInset={insets.top} />

          {/* A white sheet rises over the header with round top corners: who this is and
              whether Haddak checked them. */}
          <View style={styles.sheet}>
            <View style={[styles.heroHead, { flexDirection: row }]}>
              <View style={styles.flexText}>
                <Txt role="label" color="textMuted">
                  {categoryName(provider.category)} · {provider.area_name}
                </Txt>
                <Txt role="display" accessibilityRole="header" content>
                  {provider.name}
                </Txt>
              </View>
              {/* The provider posted an update: their photo, ringed, opens it. */}
              {provider.has_active_story ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={f(s.stories.open, { name: provider.name })}
                  accessibilityHint={s.stories.openHint}
                  onPress={() => openStories(provider)}
                  style={({ pressed }) => (pressed ? styles.dim : null)}
                >
                  <StoryRing active box={size.avatarLarge} round={radius.md}>
                    <Photo
                      uri={provider.cover_photo_url}
                      fallbackIcon={provider.category.icon} categoryId={provider.category.id}
                      fallbackIconSize={size.icon}
                      style={styles.fill}
                    />
                  </StoryRing>
                </Pressable>
              ) : null}
            </View>

            {/* A sponsored profile carries the sponsor's own line. */}
            {provider.sponsored && provider.sponsor_hook ? (
              <Txt role="bodyStrong" content="block">
                {provider.sponsor_hook}
              </Txt>
            ) : null}

            {/* The trust row: the blue Verified pill (or the outlined Not verified one), then the
                quiet marks, and one line saying what the pill means. */}
            <View
              style={styles.trust}
              accessible
              accessibilityLabel={
                provider.verified
                  ? `${s.badges.verified}. ${s.badges.verifiedBody}`
                  : `${s.badges.notVerified}. ${s.badges.notVerifiedBody}`
              }
            >
              <View style={[styles.badges, { flexDirection: row }]}>
                {provider.verified ? <VerifiedBadge decorative /> : <NotVerifiedBadge decorative />}
              </View>
              <Txt role="label" color="textMuted">
                {provider.verified ? s.badges.verifiedBody : s.badges.notVerifiedBody}
              </Txt>
            </View>

            {hasMarks ? (
              <View style={[styles.badges, { flexDirection: row }]}>
                {provider.available_now ? <AvailableTag /> : null}
                {provider.sponsored ? <SponsoredTag /> : null}
                {provider.featured ? <FeaturedTag /> : null}
                {provider.founding_member ? <FoundingBadge /> : null}
              </View>
            ) : null}

            {/* Nobody owns this listing yet: it came from a suggestion. A quiet mark, no box. */}
            {provider.claimed ? null : (
              <View style={[styles.community, { flexDirection: row }]} accessible>
                <Users color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
                <View style={styles.flexText}>
                  <Txt role="label">{s.badges.community}</Txt>
                  <Txt role="label" color="textMuted">
                    {provider.data_source === 'osm' ? s.badges.communityOsmBody : s.badges.communityBody}
                  </Txt>
                </View>
              </View>
            )}

            {/* Followers (and contacts this month), and the Follow pill (signed out, it opens sign-in first). */}
            <View style={[styles.followRow, { flexDirection: row }]}>
              <View style={styles.flexText}>
                <View style={[styles.countLine, { flexDirection: row }]}>
                  <Users color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
                  <Txt role="label" color="textMuted" style={styles.flexText}>
                    {plural(s.follow.count, followerCount)}
                  </Txt>
                </View>
                {shownContacts > 0 ? (
                  <View style={[styles.countLine, { flexDirection: row }]}>
                    <MessageCircle color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
                    <Txt role="label" color="textMuted" style={styles.flexText}>
                      {plural(s.provider.contactCount, shownContacts)}
                    </Txt>
                  </View>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isFollowing
                    ? f(s.follow.unfollowLabel, { name: provider.name })
                    : f(s.follow.followLabel, { name: provider.name })
                }
                accessibilityState={{ selected: isFollowing, busy: followBusy }}
                onPress={() => void follow(provider, isFollowing, followerCount)}
                // 40 dp to the eye; hitSlop makes the touch target 48.
                hitSlop={space.xs}
                android_ripple={{ color: colors.surfaceTintStrong }}
                style={({ pressed }) => [
                  styles.follow,
                  { flexDirection: row },
                  isFollowing ? styles.following : null,
                  pressed ? styles.dim : null,
                ]}
              >
                {isFollowing ? (
                  <Check color={colors.text} size={size.iconSmall} strokeWidth={size.strokeBold} />
                ) : (
                  <Plus color={colors.onPrimary} size={size.iconSmall} strokeWidth={size.strokeBold} />
                )}
                <Txt role="action" color={isFollowing ? 'text' : 'onPrimary'}>
                  {isFollowing ? s.follow.following : s.follow.follow}
                </Txt>
              </Pressable>
            </View>
          </View>

          {/* The cards on the ground under the sheet. */}
          <View style={styles.body}>
            {/* Rating, distance, price: three facts in one white card, in the same order as on a result card. */}
            <FadeUp index={nextOrder()} style={styles.factsCard}>
              <View style={[styles.facts, { flexDirection: row }]}>
                <View
                  style={styles.fact}
                  accessible
                  accessibilityLabel={[
                    plural(s.rating.label, shown.review_count, { rating: shown.avg_rating.toFixed(1) }),
                    provider.confirmed_hires > 0 ? plural(s.hire.confirmed, provider.confirmed_hires) : null,
                  ]
                    .filter(Boolean)
                    .join('. ')}
                >
                  <View style={[styles.factValue, { flexDirection: row }]}>
                    {shown.review_count > 0 ? (
                      <Star color={colors.rating} fill={colors.rating} size={size.iconSmall} />
                    ) : null}
                    <Txt role="title">
                      {shown.review_count > 0 ? shown.avg_rating.toFixed(1) : s.rating.none}
                    </Txt>
                  </View>
                  <Txt role="caption" color="textMuted" center>
                    {s.provider.rating}
                  </Txt>
                  {/* "Did you hire them?" answers from the last 90 days, shown only when there are some. */}
                  {provider.confirmed_hires > 0 ? (
                    <Txt role="caption" color="onPrimarySoft" center style={styles.hires}>
                      {plural(s.hire.confirmed, provider.confirmed_hires)}
                    </Txt>
                  ) : null}
                </View>
                {provider.distance_m !== null ? (
                  <View style={[styles.fact, mirror(styles.factDivided)]} accessible>
                    <View style={[styles.factValue, { flexDirection: row }]}>
                      <MapPin color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
                      <Txt role="title">{distance(provider.distance_m)}</Txt>
                    </View>
                    <Txt role="caption" color="textMuted" center>
                      {s.provider.distance}
                    </Txt>
                  </View>
                ) : null}
                <View style={[styles.fact, styles.factWide, mirror(styles.factDivided)]} accessible>
                  <View style={[styles.factValue, { flexDirection: row }]}>
                    <Banknote color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
                    <Txt role="title" numberOfLines={2} style={styles.factText} content>
                      {provider.price_text ?? s.provider.askPrice}
                    </Txt>
                  </View>
                  <Txt role="caption" color="textMuted" center>
                    {s.provider.price}
                  </Txt>
                </View>
              </View>

              {/* The owner's own words about their price (FAIR_PRICE.md 3.6), under a hairline in the same card. */}
              {provider.price_note ? (
                <View
                  style={styles.priceNote}
                  accessible
                  accessibilityLabel={`${s.fairPrice.noteOnProfile}: ${provider.price_note}`}
                >
                  <Txt role="caption" color="textMuted">
                    {s.fairPrice.noteOnProfile}
                  </Txt>
                  <Txt role="label" content="block">
                    {provider.price_note}
                  </Txt>
                </View>
              ) : null}
            </FadeUp>

            {provider.active_banner ? (
              <FadeUp index={nextOrder()}>
                <OfferBlock banner={provider.active_banner} />
              </FadeUp>
            ) : null}

            {provider.opening_hours ? (
              <FadeUp index={nextOrder()}>
                <OpeningHoursSection hours={provider.opening_hours} open={provider.open_now} />
              </FadeUp>
            ) : null}

            {/* The menu and services (docs/RAG.md): the same list Jarak AI searches. */}
            {provider.offerings && provider.offerings.length > 0 ? (
              <FadeUp index={nextOrder()}>
                <MenuSection offerings={provider.offerings} />
              </FadeUp>
            ) : null}

            {provider.description ? (
              <FadeUp index={nextOrder()} style={styles.section}>
                <Txt role="headline" accessibilityRole="header">
                  {s.provider.about}
                </Txt>
                <Txt content="block">{provider.description}</Txt>
              </FadeUp>
            ) : null}

            <FadeUp index={nextOrder()}>
              <ProviderReviews provider={shown} onChanged={() => refreshRating(provider)} />
            </FadeUp>

            {/* Nobody owns this listing: invite the owner to claim it, or to ask for it to be removed. */}
            {provider.claimed ? null : (
              <FadeUp index={nextOrder()} style={styles.claimCard}>
                <View style={[styles.claimHead, { flexDirection: row }]}>
                  <View style={styles.claimMark}>
                    <Store color={colors.signatureStrong} size={size.icon} strokeWidth={size.stroke} />
                  </View>
                  <View style={styles.flexText}>
                    <Txt role="title" accessibilityRole="header">
                      {s.claim.cardTitle}
                    </Txt>
                    <Txt role="label" color="textMuted">
                      {s.claim.cardBody}
                    </Txt>
                  </View>
                </View>
                <Button label={s.claim.cardAction} compact onPress={claim} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={s.claim.notYours}
                  onPress={() => setSheet('remove')}
                  hitSlop={{ top: space.sm, bottom: space.sm }}
                  style={({ pressed }) => [styles.claimLink, pressed ? styles.dim : null]}
                >
                  <Txt role="label" color="textMuted" center>
                    {s.claim.notYours}
                  </Txt>
                </Pressable>
              </FadeUp>
            )}

            {/* Reporting is rare, so it is a quiet line at the very end, not a button. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.report.open}
              onPress={() => setSheet('report')}
              style={({ pressed }) => [styles.reportLink, { flexDirection: row }, pressed ? styles.dim : null]}
            >
              <Flag color={colors.textMuted} size={size.iconSmall} strokeWidth={size.stroke} />
              <Txt role="label" color="textMuted" style={styles.reportText}>
                {s.report.open}
              </Txt>
            </Pressable>

            {provider.data_source === 'osm' ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={s.provider.osmAttribution}
                accessibilityHint={s.provider.osmAttributionHint}
                onPress={openOsmCopyright}
                style={({ pressed }) => [styles.attribution, pressed ? styles.dim : null]}
              >
                <Txt role="caption" color="textMuted" center>
                  {s.provider.osmAttribution}
                </Txt>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScrollView>

      {/* Once the header has scrolled away, a white bar fades in behind the controls
          so they never sit on top of the text. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.overlayBacking,
          {
            height: barHeight,
            opacity: scrollY.interpolate({
              inputRange: [Math.max(0, barFadeEnd - space.xxl), barFadeEnd],
              outputRange: [0, 1],
              extrapolate: 'clamp',
            }),
          },
        ]}
      />

      {/* Controls over the header. */}
      <View
        style={[styles.overlayBar, { top: insets.top + space.sm, flexDirection: row }]}
        pointerEvents="box-none"
      >
        <IconButton icon={BackIcon} label={s.common.back} onPress={goBack} tone={controlTone} style={controlStyle} />
        <View style={[styles.overlayGroup, { flexDirection: row }]}>
          {/* The heart: an outline when not saved, filled blue when saved. It swells for a moment on a tap. */}
          <Animated.View style={{ transform: [{ scale: pulse }] }}>
            <IconButton
              icon={Heart}
              label={saved ? s.saved.remove : s.saved.save}
              selected={saved}
              color={saved ? savedColor : undefined}
              fill={saved ? savedColor : undefined}
              onPress={() => toggleSaved(provider)}
              tone={controlTone}
              style={controlStyle}
            />
          </Animated.View>
          <IconButton
            icon={Share2}
            label={s.provider.share}
            onPress={() => setSheet('share')}
            tone={controlTone}
            style={controlStyle}
          />
        </View>
      </View>

      {/* The sticky action bar: WhatsApp in its own green, Call in ink, Directions outlined. */}
      <View style={[styles.dock, { paddingBottom: insets.bottom + space.md }]}>
        <View style={[styles.column, styles.dockInner]}>
          {notice ? (
            <View style={[styles.notice, { flexDirection: row }]} accessibilityRole="alert">
              <Txt role="label" color="onDangerSoft" style={styles.noticeText}>
                {notice}
              </Txt>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={s.provider.dismiss}
                onPress={() => setNotice(null)}
                hitSlop={space.sm}
                style={styles.noticeClose}
              >
                <X color={colors.onDangerSoft} size={size.icon} strokeWidth={size.stroke} />
              </Pressable>
            </View>
          ) : null}
          {provider.phone ? null : (
            <Txt role="label" color="textMuted" center>
              {s.provider.noPhone}
            </Txt>
          )}
          {/* B38: anyone may send the missing number; the founder checks it first. */}
          {provider.phone || provider.claimed ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.addPhone.open}
              onPress={() => setSheet('phone')}
              hitSlop={{ top: space.sm, bottom: space.sm }}
              style={({ pressed }) => [styles.claimLink, pressed ? styles.dim : null]}
            >
              <Txt role="label" color="signal" center style={styles.reportText}>
                {s.addPhone.open}
              </Txt>
            </Pressable>
          )}
          <View style={[styles.actions, { flexDirection: row }]}>
            {provider.phone ? (
              <>
                {/* A landline has no WhatsApp; Call then takes the wide spot. */}
                {whatsappNumber(provider.phone, provider.whatsapp) ? (
                  <Button
                    label={s.provider.whatsapp}
                    accessibilityLabel={f(s.provider.whatsappLabel, { name: provider.name })}
                    icon={MessageCircle}
                    variant="whatsapp"
                    compact
                    onPress={() => void contact('whatsapp', provider)}
                    style={styles.actionPrimary}
                  />
                ) : null}
                <Button
                  label={s.provider.call}
                  accessibilityLabel={f(s.provider.callLabel, { name: provider.name })}
                  icon={Phone}
                  variant="primary"
                  compact
                  onPress={() => void contact('call', provider)}
                  style={
                    whatsappNumber(provider.phone, provider.whatsapp) ? styles.actionSecondary : styles.actionPrimary
                  }
                />
              </>
            ) : null}
            <Button
              label={s.provider.directions}
              accessibilityLabel={f(s.provider.directionsLabel, { name: provider.name })}
              icon={Navigation}
              variant="outline"
              compact
              onPress={() => void directions(provider)}
              style={styles.actionPrimary}
            />
          </View>
        </View>
      </View>

      {sheet === 'share' ? (
        <Sheet title={s.share.title} closeLabel={s.share.close} onClose={() => setSheet(null)}>
          <Txt color="textMuted">{s.share.intro}</Txt>
          <ShareProfile
            slug={provider.slug}
            name={provider.name}
            onPoster={() => {
              setSheet(null);
              router.push({ pathname: '/poster/[slug]', params: { slug: provider.slug } });
            }}
          />
        </Sheet>
      ) : null}
      {sheet === 'report' || sheet === 'remove' ? (
        <ReportSheet
          providerId={provider.id}
          name={provider.name}
          unclaimed={!provider.claimed}
          initialReason={sheet === 'remove' ? 'remove_my_business' : undefined}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'claim' || codeSheetOpen ? (
        <ClaimSheet
          providerId={provider.id}
          name={provider.name}
          initialCode={claimCodeParam}
          onClose={() => {
            setSheet(null);
            setCodeOffered(true);
            // After a claim with the code the listing is theirs: show it as owned.
            load.reload();
          }}
        />
      ) : null}
      {sheet === 'phone' ? (
        <AddPhoneSheet providerId={provider.id} name={provider.name} onClose={() => setSheet(null)} />
      ) : null}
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
  plainBar: {
    paddingHorizontal: space.sm,
    paddingTop: space.xs,
  },
  loading: {
    padding: space.lg,
    gap: space.md,
  },
  overlayBar: {
    position: 'absolute',
    left: space.sm,
    right: space.sm,
    justifyContent: 'space-between',
  },
  overlayGroup: {
    gap: space.sm,
  },
  overlayBacking: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: c.surface,
    borderBottomWidth: size.hairline,
    borderBottomColor: c.border,
  },
  // Round controls on the ink header: see-through white, as on Home's hero card.
  inkControl: {
    backgroundColor: c.heroControl,
  },
  // Photo counter; it sits above the part of the photo the sheet covers.
  counter: {
    position: 'absolute',
    bottom: size.sheetOverlap + space.md,
    backgroundColor: c.scrim,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xxs,
  },
  // The header of a profile with no photos: ink, with the rings and the hue square in the middle.
  inkHeader: {
    backgroundColor: c.hero,
    overflow: 'hidden',
  },
  inkCentre: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  inkRings: {
    position: 'absolute',
  },
  // The same rounded square as a category tile on Home.
  hueSquare: {
    width: size.hueTile,
    height: size.hueTile,
    borderRadius: radius.md + space.xxs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The white sheet that rises over the header: name, trust, followers.
  sheet: {
    marginTop: -size.sheetOverlap,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    backgroundColor: c.surface,
    paddingHorizontal: space.xl,
    paddingTop: space.xxl,
    paddingBottom: space.lg,
    gap: space.md,
  },
  // The cards on the ground under the sheet.
  body: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.md,
  },
  heroHead: {
    alignItems: 'flex-start',
    gap: space.md,
  },
  fill: {
    flex: 1,
    alignSelf: 'stretch',
  },
  dim: {
    opacity: opacity.pressed,
  },
  flexText: {
    flex: 1,
    minWidth: 0,
  },
  trust: {
    gap: space.sm,
    marginTop: space.xs,
  },
  badges: {
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
  },
  community: {
    alignItems: 'flex-start',
    gap: space.sm,
  },
  // Followers and Follow, under a hairline at the foot of the sheet.
  followRow: {
    alignItems: 'center',
    gap: space.md,
    marginTop: space.xs,
    paddingTop: space.md,
    borderTopWidth: size.hairline,
    borderTopColor: c.divider,
  },
  countLine: {
    alignItems: 'center',
    gap: space.sm,
  },
  // The Follow pill: ink; a grey tonal pill once following.
  follow: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs + space.xxs,
    minHeight: size.segment + space.xs,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    overflow: 'hidden',
  },
  following: {
    backgroundColor: c.surfaceTint,
  },
  hoursHead: {
    alignItems: 'center',
    gap: space.md,
    marginBottom: space.xs,
  },
  hoursRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
  },
  // Today: a faint grey band inside the white card, heavier text and a small pale-blue "Today" tag.
  hoursToday: {
    backgroundColor: c.surfaceInset,
  },
  hoursDay: {
    flex: 1,
    alignItems: 'center',
    gap: space.sm,
  },
  todayTag: {
    minHeight: size.badge - space.xs,
    justifyContent: 'center',
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: c.accent,
  },
  hoursRange: {
    alignItems: 'center',
    gap: space.xs,
  },
  // The three facts share one white card, split by hairlines: one box instead of three.
  factsCard: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    boxShadow: elevation.card,
  },
  facts: {
    paddingVertical: space.lg,
  },
  fact: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xxs,
  },
  // borderStart, through `mirror`, follows the reading direction: the hairline mirrors in Arabic.
  factDivided: {
    borderStartWidth: size.hairline,
    borderColor: c.divider,
  },
  factWide: {
    flex: 1.5,
  },
  hires: {
    marginTop: space.xs,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: c.primarySoft,
  },
  factValue: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    maxWidth: '100%',
  },
  factText: {
    flexShrink: 1,
  },
  // The owner's price description, at the foot of the facts card under a hairline.
  priceNote: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.xxs,
    borderTopWidth: size.hairline,
    borderTopColor: c.divider,
  },
  // Each section is a white card with the one soft shadow.
  section: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: space.xl,
    gap: space.sm,
    boxShadow: elevation.card,
  },
  sectionTitle: {
    flex: 1,
  },
  reportLink: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: space.sm,
    minHeight: size.touch,
    paddingHorizontal: space.lg,
    marginTop: space.sm,
  },
  reportText: {
    textDecorationLine: 'underline',
  },
  // "Is this your business?": calm pale amber, no shadow (an invitation, not a card),
  // a line icon on a white square.
  claimCard: {
    gap: space.md,
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: c.signatureSoft,
  },
  claimHead: {
    alignItems: 'flex-start',
    gap: space.md,
  },
  claimMark: {
    width: size.trustDisc,
    height: size.trustDisc,
    borderRadius: radius.md,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimLink: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: size.touch,
    paddingHorizontal: space.md,
  },
  attribution: {
    alignSelf: 'center',
    justifyContent: 'center',
    minHeight: size.touch,
    paddingHorizontal: space.lg,
  },
  // The sticky action bar: white over a hairline.
  dock: {
    backgroundColor: c.surface,
    borderTopWidth: size.hairline,
    borderTopColor: c.border,
    paddingHorizontal: space.md,
    paddingTop: space.md,
  },
  dockInner: {
    gap: space.sm,
  },
  actions: {
    gap: space.sm,
  },
  // Each button is as wide as its words need, and they share what is left over.
  actionPrimary: {
    flexGrow: 1,
  },
  actionSecondary: {
    flexGrow: 1,
  },
  notice: {
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: c.dangerSoft,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  noticeText: {
    flex: 1,
  },
  // 32 dp visible, 48 dp with its hitSlop.
  noticeClose: {
    width: space.xxxl,
    height: space.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
