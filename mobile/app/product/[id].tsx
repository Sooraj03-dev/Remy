// mobile/app/product/[id].tsx
// Product details screen — Displays live product data, seller details, and status badges

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import { ProductGallery } from '@components/product/ProductGallery';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth, useUser } from '@clerk/clerk-expo';
import {
  AppIcon,
  ClayButton,
  ClayCard,
  ClayInput,
  StatusBadge,
  StaggeredItem,
  HeartBurst,
  VerifiedBadge,
  useToast,
} from '@components/index';
import { Durations, Easings } from '@constants/motion';
import { RemyArt } from '@components/ui/RemyArt';
import { RemyMascot } from '@components/ui/RemyMascot';
import { Colors, Spacing, Radius, Typography, FontFamily } from '@constants/theme';
import { Copy } from '@constants/copy';
import {
  fetchProductById,
  fetchMyProfile,
  addToWishlist,
  removeFromWishlist,
  checkWishlist,
  submitReport,
  startConversationWithSeller,
} from '../../services/api';
import type { Product, ReportReason } from '../../../shared/types';

const conditionLabel: Record<string, string> = {
  new: 'Brand New',
  like_new: 'Like New',
  good: 'Good',
  fair: 'Fair',
};

export default function ProductDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { getToken } = useAuth();
  const { user } = useUser();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const scrollY = useSharedValue(0);
  const { showToast } = useToast();

  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });

  const [product, setProduct] = useState<Product | null>(null);
  const [myProfileId, setMyProfileId] = useState<string | null>(null);
  const [inWishlist, setInWishlist] = useState(false);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Community report modal states
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [chatStarting, setChatStarting] = useState(false);

  const handleStartChat = async () => {
    if (!product) return;
    setChatStarting(true);
    try {
      const token = await getTokenRef.current();
      if (!token) {
        Alert.alert('Sign In Required', 'Please sign in to message the seller.');
        return;
      }
      const result = await startConversationWithSeller(token, product.id);
      router.push(`/chat/${result.orderId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not open chat.';
      console.warn('[Chat start error]', { productId: product.id, error: msg });
      Alert.alert('Chat Error', msg);
    } finally {
      setChatStarting(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!product) return;
    setSubmittingReport(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Please sign in to submit a report.');

      await submitReport(token, {
        targetType: 'product',
        targetId: product.id,
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      });

      setReportModalVisible(false);
      Alert.alert(
        'Report Submitted',
        'Thank you for keeping our campus community safe. A moderator has queued this listing for review.',
      );
    } catch (err) {
      Alert.alert('Report Error', err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const loadProduct = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const token = await getTokenRef.current().catch(() => null);
      const data = await fetchProductById(id, token);
      setProduct(data);
      if (token) {
        checkWishlist(token, id).then((res) => setInWishlist(res.inWishlist)).catch(() => {});
        fetchMyProfile(token).then((p) => setMyProfileId(p.id)).catch(() => {});
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not load product details.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const handleToggleWishlist = async () => {
    if (!id) return;
    setWishlistLoading(true);
    try {
      const token = await getToken();
      if (!token) {
        Alert.alert('Sign In Required', 'Please sign in to save items to your wishlist.');
        return;
      }

      if (inWishlist) {
        await removeFromWishlist(token, id);
        setInWishlist(false);
      } else {
        await addToWishlist(token, id);
        setInWishlist(true);
        showToast(Copy.success.wishlistSaved, 'success');
      }
    } catch {
      Alert.alert('Error', 'Could not update wishlist.');
    } finally {
      setWishlistLoading(false);
    }
  };

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  if (loading) {
    return (
      <View style={[styles.container, styles.centerBox]}>
        <RemyMascot state="loading" status={Copy.loading.product[0]} paused={!focused} />
      </View>
    );
  }

  if (error || !product) {
    return (
      <View style={[styles.container, styles.centerBox]}>
        <ClayCard variant="peach" style={styles.errorCard}>
          <RemyArt size={110} />
          <Text style={Typography.bodyBold}>Product Not Available</Text>
          <Text style={[Typography.caption, styles.errorText]}>
            {error || 'This listing may have been removed or is pending approval.'}
          </Text>
          <ClayButton
            label="Go Back"
            leftIcon="back"
            variant="secondary"
            onPress={() => router.back()}
            style={{ marginTop: Spacing.sm }}
          />
        </ClayCard>
      </View>
    );
  }

  const userEmail = user?.primaryEmailAddress?.emailAddress?.toLowerCase();
  const isOwner = Boolean(
    (myProfileId && product.sellerId === myProfileId) ||
    (userEmail && product.sellerEmail && product.sellerEmail.toLowerCase() === userEmail),
  );

  return (
    <View style={styles.container}>
      {focused ? <StatusBar style="light" translucent backgroundColor="transparent" /> : null}

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: (isOwner ? Spacing.xxxl : 112) + insets.bottom },
        ]}
      >
        {/* Edge-to-edge Parallax Hero Image */}
        <ProductGallery
          key={product.id}
          title={product.title}
          images={product.images ?? []}
          topInset={insets.top}
          scrollY={scrollY}
        />

        <View style={styles.content}>
          {/* Status & verification badges */}
          <StaggeredItem index={0} style={styles.badgeRow}>
            <StatusBadge status={product.status} />
            {product.aiVerified ? <VerifiedBadge label="AI Verified" /> : null}
            {product.status === 'verified' ? <VerifiedBadge label="Verified listing" /> : null}
            {product.status === 'pending_review' && (
              <ClayCard variant="lavender" style={styles.verifiedBadge}>
                <View style={styles.inlineIconRow}>
                  <AppIcon name="time" size={13} tint="primary" />
                  <Text style={styles.pendingText}>In Verification Queue</Text>
                </View>
              </ClayCard>
            )}
          </StaggeredItem>

          {/* Rejection Reason if applicable */}
          {product.status === 'rejected' && product.rejectionReason && (
            <ClayCard variant="peach" style={styles.rejectionCard}>
              <Text style={Typography.bodyBold}>Moderator Note:</Text>
              <Text style={Typography.caption}>{product.rejectionReason}</Text>
            </ClayCard>
          )}

          {/* Title & Price */}
          <StaggeredItem index={1}>
            <View style={styles.titleRow}>
              <Text style={[Typography.h2, styles.titleText]}>{product.title}</Text>
              <HeartBurst
                active={inWishlist}
                onPress={handleToggleWishlist}
                size={26}
                disabled={wishlistLoading}
              />
            </View>
            <Text style={styles.price}>₹{product.price.toLocaleString('en-IN')}</Text>
          </StaggeredItem>

          {/* Metadata Card */}
          <StaggeredItem index={2}>
            <ClayCard variant="lavender" style={styles.metaCard}>
              <View style={styles.metaRow}>
                <Text style={Typography.captionBold}>Condition</Text>
                <Text style={Typography.caption}>
                  {conditionLabel[product.condition] || product.condition}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Text style={Typography.captionBold}>Category</Text>
                <Text style={Typography.caption}>
                  {product.category.toUpperCase()}
                </Text>
              </View>
              {product.campusLocation ? (
                <View style={styles.metaRow}>
                  <Text style={Typography.captionBold}>Meetup Point</Text>
                  <View style={styles.inlineIconRow}>
                    <AppIcon name="location" size={14} tint="textSecondary" />
                    <Text style={Typography.caption}>{product.campusLocation}</Text>
                  </View>
                </View>
              ) : null}
              <View style={styles.metaRow}>
                <Text style={Typography.captionBold}>Listed On</Text>
                <Text style={Typography.caption}>
                  {new Date(product.createdAt).toLocaleDateString()}
                </Text>
              </View>
            </ClayCard>
          </StaggeredItem>

          {/* Description */}
          {product.description ? (
            <StaggeredItem index={3} style={styles.descBlock}>
              <Text style={[Typography.h3, styles.sectionTitle]}>
                Description
              </Text>
              <Text style={Typography.body}>{product.description}</Text>
            </StaggeredItem>
          ) : null}

          {/* Seller Card */}
          <StaggeredItem index={4} style={styles.descBlock}>
            <Text style={[Typography.h3, styles.sectionTitle]}>
              Seller Information
            </Text>
            <ClayCard style={styles.sellerCard}>
              <View style={styles.sellerAvatar}>
                <Text style={styles.sellerAvatarText}>
                  {product.sellerName ? product.sellerName[0].toUpperCase() : 'S'}
                </Text>
              </View>
              <View style={styles.sellerMeta}>
                <Text style={Typography.bodyBold}>{product.sellerName}</Text>
                {product.sellerEmail && (
                  <Text style={Typography.caption}>{product.sellerEmail}</Text>
                )}
              </View>
            </ClayCard>
          </StaggeredItem>

          {/* Secondary / Owner Actions */}
          <View style={styles.actions}>
            {isOwner ? (
              <ClayButton
                label="Manage in Seller Dashboard"
                variant="primary"
                onPress={() => router.push('/seller/dashboard')}
                style={styles.actionButton}
              />
            ) : (
              <ClayButton
                label="Report Listing"
                leftIcon="flag"
                variant="ghost"
                onPress={() => setReportModalVisible(true)}
                style={styles.actionButton}
              />
            )}
          </View>
        </View>
      </Animated.ScrollView>

      {/* Sticky Bottom Action Bar for Buyers */}
      {!isOwner ? (
        <Animated.View
          entering={reduced ? undefined : FadeInDown.duration(Durations.standard).easing(Easings.enter)}
          style={[styles.stickyBar, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}
        >
          <ClayButton
            label="Chat"
            leftIcon="chats"
            variant="secondary"
            loading={chatStarting}
            onPress={handleStartChat}
            style={styles.stickyChatBtn}
          />
          {product.status === 'available' || product.status === 'verified' ? (
            <ClayButton
              label="Buy Now"
              variant="primary"
              onPress={() => router.push(`/order/checkout/${product.id}`)}
              style={styles.stickyBuyBtn}
            />
          ) : (
            <ClayButton
              label={product.status.replace('_', ' ').toUpperCase()}
              variant="secondary"
              disabled
              style={styles.stickyBuyBtn}
            />
          )}
        </Animated.View>
      ) : null}

      {/* Floating edge-to-edge Back button over top scrim */}
      <Pressable
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={8}
        style={({ pressed }) => [
          styles.floatingBack,
          { top: insets.top + Spacing.xs },
          pressed && styles.floatingBackPressed,
        ]}
      >
        <AppIcon name="back" size={22} tint="textPrimary" />
      </Pressable>

      {/* Community Report Modal */}
      <Modal
        visible={reportModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setReportModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <ClayCard variant="peach" style={styles.modalCard}>
            <View style={styles.inlineIconRow}>
              <AppIcon name="safeZone" size={18} tint="primary" />
              <Text style={Typography.h3}>Report Listing</Text>
            </View>
            <Text style={[Typography.caption, { marginVertical: Spacing.xs }]}>
              Help keep the campus marketplace safe. Select reason for reporting this listing:
            </Text>

            <View style={{ gap: Spacing.xs, marginVertical: Spacing.sm }}>
              {(
                [
                  { label: 'Spam or Misleading', val: 'spam' },
                  { label: 'Inappropriate Content', val: 'inappropriate' },
                  { label: 'Suspected Scam', val: 'scam' },
                  { label: 'Counterfeit / Replica', val: 'counterfeit' },
                  { label: 'Harassment or Abuse', val: 'harassment' },
                  { label: 'Other Guideline Violation', val: 'other' },
                ] as const
              ).map((opt) => (
                <Pressable
                  key={opt.val}
                  onPress={() => setReportReason(opt.val)}
                  style={{
                    padding: Spacing.sm,
                    borderRadius: Radius.sm,
                    backgroundColor: reportReason === opt.val ? Colors.primary : Colors.white,
                  }}
                >
                  <Text
                    style={[
                      Typography.captionBold,
                      { color: reportReason === opt.val ? Colors.white : Colors.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <ClayInput
              label="Additional Details (Optional)"
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder="Provide extra context for student moderators..."
              multiline
              numberOfLines={3}
            />

            <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md }}>
              <ClayButton
                label={submittingReport ? 'Submitting...' : 'Submit Report'}
                variant="primary"
                onPress={handleSubmitReport}
                loading={submittingReport}
                style={{ flex: 1 }}
              />
              <ClayButton
                label="Cancel"
                variant="ghost"
                onPress={() => setReportModalVisible(false)}
                style={{ flex: 1 }}
              />
            </View>
          </ClayCard>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centerBox: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.base,
  },
  floatingBack: {
    position: 'absolute',
    left: Spacing.base,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(250,246,241,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.shadowColor,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 6,
  },
  floatingBackPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.9,
  },
  scroll: { paddingBottom: Spacing.xxxl },
  content: { padding: Spacing.base, gap: Spacing.base },
  badgeRow: { flexDirection: 'row', gap: Spacing.xs, alignItems: 'center', flexWrap: 'wrap' },
  inlineIconRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  verifiedBadge: { paddingVertical: 4, paddingHorizontal: 10 },
  verifiedText: { fontSize: 12, fontFamily: FontFamily.label, color: Colors.successText },
  pendingText: { fontSize: 12, fontFamily: FontFamily.label, color: Colors.primary },
  rejectionCard: { padding: Spacing.sm, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  titleText: { flex: 1 },
  price: { ...Typography.h1, color: Colors.primary },
  metaCard: { gap: Spacing.sm },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  descBlock: { gap: Spacing.xs },
  sectionTitle: { marginBottom: 2 },
  sellerCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  sellerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerAvatarText: { color: Colors.white, fontFamily: FontFamily.bodyBold, fontSize: 18 },
  sellerMeta: { flex: 1, gap: 2 },
  actions: { gap: Spacing.sm, marginTop: Spacing.xs },
  actionButton: { width: '100%' },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    shadowColor: Colors.shadowColor,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 10,
  },
  stickyChatBtn: { minWidth: 112 },
  stickyBuyBtn: { flex: 1 },
  errorCard: { alignItems: 'center', padding: Spacing.xl, gap: Spacing.sm },
  errorEmoji: { fontSize: 40 },
  errorText: { color: Colors.error, textAlign: 'center' },
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: { width: '100%', maxWidth: 400, padding: Spacing.lg },
});
