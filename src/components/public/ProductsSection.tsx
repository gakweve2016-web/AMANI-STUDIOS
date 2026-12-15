import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCms } from '../../context/CmsContext';
import { handleFirestoreError, OperationType } from '../../lib/firebase';
import { obtainFormToken, postProtectedFormJson } from '../../lib/formToken';
import { getAspectClassForOrientation } from '../../lib/mediaFraming';
import { clampString, FIELD_LIMITS, formatCurrency, isValidEmail } from '../../lib/validation';
import type { ProductItem, ProductOrderLineItem } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { Reveal, ScrollColorSection, StaggerGroup, StaggerItem, STUDIO_EASE } from '../MotionPrimitives';

interface BagEntry {
  productId: string;
  quantity: number;
}

const BAG_STORAGE_KEY = 'amani_equipment_bag_v1';

export function ProductsSection() {
  const { products, settings } = useCms();
  const prefersReduced = useReducedMotion();
  const submittingRef = useRef(false);

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [bagOpen, setBagOpen] = useState(false);
  const [bag, setBag] = useState<BagEntry[]>(() => {
    try {
      const raw = window.sessionStorage.getItem(BAG_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (e): e is BagEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof (e as BagEntry).productId === 'string' &&
          typeof (e as BagEntry).quantity === 'number' &&
          (e as BagEntry).quantity > 0
      );
    } catch {
      return [];
    }
  });
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Order Checkout Form State
  const [customerName, setCustomerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [fulfillmentMethod, setFulfillmentMethod] = useState<'Studio Pickup' | 'Delivery'>('Studio Pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    orderId: string;
    customerName: string;
    totalAmount: number;
    fulfillmentMethod: 'Studio Pickup' | 'Delivery';
    items: ProductOrderLineItem[];
  } | null>(null);

  const visibleProducts = useMemo(
    () => products.filter((p) => p.published !== false),
    [products]
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(visibleProducts.map((p) => p.category).filter(Boolean)));
    return ['All', ...unique];
  }, [visibleProducts]);

  useEffect(() => {
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory('All');
    }
  }, [categories, selectedCategory]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === 'All') return visibleProducts;
    return visibleProducts.filter((p) => p.category === selectedCategory);
  }, [visibleProducts, selectedCategory]);

  // Persist bag to sessionStorage
  useEffect(() => {
    try {
      window.sessionStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(bag));
    } catch {
      // Ignore storage restriction
    }
  }, [bag]);

  // Warm form anti-bot token only when customer opens the Equipment Bag checkout drawer
  useEffect(() => {
    if (bagOpen) {
      void obtainFormToken();
    }
  }, [bagOpen]);

  // Close drawer with Escape
  useEffect(() => {
    if (!bagOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBagOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bagOpen]);

  // Resolve bag entries against live catalog products
  const resolvedBagItems = useMemo(() => {
    return bag
      .map((entry) => {
        const product = visibleProducts.find((p) => p.id === entry.productId);
        if (!product || !product.inStock) return null;
        const maxQty =
          typeof product.stockQuantity === 'number' && product.stockQuantity > 0
            ? product.stockQuantity
            : 25;
        const quantity = Math.min(Math.max(1, entry.quantity), maxQty);
        return {
          product,
          quantity,
          maxQty,
          lineTotal: product.price * quantity,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [bag, visibleProducts]);

  const totalBagUnits = useMemo(
    () => resolvedBagItems.reduce((sum, item) => sum + item.quantity, 0),
    [resolvedBagItems]
  );

  const subtotalAmount = useMemo(
    () => resolvedBagItems.reduce((sum, item) => sum + item.lineTotal, 0),
    [resolvedBagItems]
  );

  if (visibleProducts.length === 0) {
    return null;
  }

  const handleAddToBag = (product: ProductItem) => {
    if (!product.inStock || product.stockQuantity === 0) return;
    const maxQty =
      typeof product.stockQuantity === 'number' && product.stockQuantity > 0
        ? product.stockQuantity
        : 25;

    setSubmittedReceipt(null);
    setSubmitError('');
    setBag((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: Math.min(item.quantity + 1, maxQty) }
            : item
        );
      }
      return [...prev, { productId: product.id, quantity: 1 }];
    });

    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1600);
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    const product = visibleProducts.find((p) => p.id === productId);
    const maxQty =
      product && typeof product.stockQuantity === 'number' && product.stockQuantity > 0
        ? product.stockQuantity
        : 25;

    setBag((prev) =>
      prev
        .map((entry) =>
          entry.productId === productId
            ? { ...entry, quantity: Math.min(entry.quantity + delta, maxQty) }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setBag((prev) => prev.filter((entry) => entry.productId !== productId));
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setSubmitError('');

    if (honeypot.trim() !== '') {
      setSubmitError('Order submission rejected.');
      return;
    }

    if (resolvedBagItems.length === 0) {
      setSubmitError('Your equipment bag is currently empty.');
      return;
    }

    const cleanName = clampString(customerName, FIELD_LIMITS.fullNameMax);
    const cleanEmail = clampString(email, FIELD_LIMITS.emailMax);
    const cleanPhone = clampString(phone, FIELD_LIMITS.phoneMax);
    const cleanAddress =
      fulfillmentMethod === 'Delivery'
        ? clampString(deliveryAddress, FIELD_LIMITS.locationMax)
        : '';
    const cleanNotes = clampString(notes, 1000);

    if (cleanName.length < FIELD_LIMITS.fullNameMin) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setSubmitError('Please enter a valid email address.');
      return;
    }
    if (cleanPhone.length < FIELD_LIMITS.phoneMin) {
      setSubmitError('Please provide a valid phone or WhatsApp number.');
      return;
    }
    if (fulfillmentMethod === 'Delivery' && cleanAddress.length < 3) {
      setSubmitError('Please provide a delivery location or street address.');
      return;
    }

    const lineItems: ProductOrderLineItem[] = resolvedBagItems.map((entry) => ({
      productId: entry.product.id,
      name: clampString(entry.product.name, 140),
      unitPrice: Math.max(0, Number(entry.product.price) || 0),
      quantity: entry.quantity,
    }));

    const computedTotal = lineItems.reduce(
      (sum, li) => sum + li.unitPrice * li.quantity,
      0
    );

    submittingRef.current = true;
    setSubmitting(true);

    try {
      let createdOrderId = '';
      try {
        const [{ addDoc, collection, serverTimestamp }, { getFirebaseDb }] = await Promise.all([
          import('firebase/firestore'),
          import('../../lib/firebase'),
        ]);
        const db = await getFirebaseDb();
        const docRef = await addDoc(collection(db, 'product_orders'), {
          customerName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          fulfillmentMethod,
          deliveryAddress: cleanAddress,
          notes: cleanNotes,
          items: lineItems,
          totalAmount: computedTotal,
          status: 'Pending',
          createdAt: serverTimestamp(),
        });
        createdOrderId = docRef.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'product_orders');
      }

      try {
        await postProtectedFormJson('/api/notify/order', {
          customerName: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          fulfillmentMethod,
          deliveryAddress: cleanAddress,
          notes: cleanNotes,
          items: lineItems,
          totalAmount: computedTotal,
          _hp: honeypot,
        });
      } catch {
        // Order record is persisted in Firestore even if notification fails
      }

      setSubmittedReceipt({
        orderId: createdOrderId || `ORD-${Date.now().toString().slice(-6)}`,
        customerName: cleanName,
        totalAmount: computedTotal,
        fulfillmentMethod,
        items: lineItems,
      });
      setBag([]);
      setCustomerName('');
      setEmail('');
      setPhone('');
      setDeliveryAddress('');
      setNotes('');
    } catch {
      setSubmitError('Unable to submit your equipment order right now. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <>
      <ScrollColorSection
        id="products"
        fromBg="#F8F7F4"
        toBg="#EFECE6"
        className="py-20 lg:py-28"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--studio-bronze)]">
                Studio Gear &amp; Equipment
              </p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-[var(--studio-ink)]">
                Production Equipment Available to Purchase
              </h2>
              <p className="text-sm sm:text-base text-[var(--studio-ink-muted)] leading-relaxed">
                Cameras, studio microphones, wireless audio kits, carbon tripods, and cinema lenses
                tested by our production crew—priced in {settings.currencyCode} for studio pickup or local delivery.
              </p>
            </div>

            <div className="flex items-center gap-3 self-start lg:self-end shrink-0">
              <button
                type="button"
                onClick={() => setBagOpen(true)}
                aria-label={`Open equipment bag (${totalBagUnits} items)`}
                className="btn-studio inline-flex items-center gap-2.5 px-5 py-3 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 text-[#F59E0B]" />
                <span>Equipment Bag</span>
                <span className="font-mono tabular-nums px-2 py-0.5 bg-current/15 text-xs">
                  {totalBagUnits}
                </span>
              </button>
            </div>
          </Reveal>

          {/* Category Filter Tabs */}
          {categories.length > 2 && (
            <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-y border-[var(--studio-border)] py-3.5">
              <div
                role="tablist"
                aria-label="Filter studio equipment by category"
                className="flex flex-wrap items-center gap-1.5"
              >
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(cat)}
                      className={`relative px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                        active
                          ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                          : 'bg-[var(--studio-surface)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] hover:bg-[var(--studio-surface-hover)] border border-[var(--studio-border)]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <span className="text-xs font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                Showing {filteredProducts.length}{' '}
                {filteredProducts.length === 1 ? 'item' : 'items'}
              </span>
            </div>
          )}

          {/* Product Catalog Grid */}
          <StaggerGroup
            key={selectedCategory}
            staggerDelay={0.06}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7 items-stretch"
          >
            {filteredProducts.map((product) => {
              const available = product.inStock && product.stockQuantity !== 0;
              const inBagQty =
                resolvedBagItems.find((item) => item.product.id === product.id)?.quantity || 0;
              const maxAllowed =
                typeof product.stockQuantity === 'number' && product.stockQuantity > 0
                  ? product.stockQuantity
                  : 25;
              const reachedMax = available && inBagQty >= maxAllowed;
              const hasDiscount =
                typeof product.compareAtPrice === 'number' &&
                product.compareAtPrice > product.price;
              const isJustAdded = justAddedId === product.id;

              return (
                <StaggerItem key={product.id} className="flex">
                  <article className="card-studio w-full bg-[var(--studio-surface)] border border-[var(--studio-border)] hover:border-[var(--studio-border-strong)] flex flex-col justify-between group">
                    <div>
                      <div
                        className={`${getAspectClassForOrientation(
                          product.framing?.orientation,
                          'aspect-[4/3]'
                        )} overflow-hidden bg-[#141413]`}
                      >
                        <MediaFrame
                          src={product.imageUrl}
                          alt={product.altText || product.name}
                          framing={product.framing}
                          lazy
                          imageVariant="card"
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          width={640}
                          height={480}
                          className="w-full h-full"
                          imgClassName="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500 ease-out"
                        />
                      </div>

                      <div className="p-6 space-y-3.5">
                        {/* Unboxed metadata row: Category · Stock */}
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[var(--studio-ink-subtle)]">
                          <span className="text-[var(--studio-bronze)] font-semibold uppercase tracking-wider">
                            {product.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              available
                                ? 'text-[var(--studio-success-text)]'
                                : 'text-[var(--studio-error-text)]'
                            }
                          >
                            {!available
                              ? 'Out of Stock'
                              : typeof product.stockQuantity === 'number' && product.stockQuantity > 0
                                ? `${product.stockQuantity} in stock`
                                : 'In Stock'}
                          </span>
                        </div>

                        <h3 className="font-editorial text-xl font-semibold text-[var(--studio-ink)] leading-snug">
                          {product.name}
                        </h3>

                        <p className="text-sm text-[var(--studio-ink-muted)] leading-relaxed">
                          {product.shortDescription}
                        </p>

                        {product.specs && product.specs.length > 0 && (
                          <ul className="border-t border-[var(--studio-border)] pt-3.5 space-y-1.5">
                            {product.specs.slice(0, 3).map((spec, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-2 text-xs text-[var(--studio-ink-secondary)]"
                              >
                                <Check className="w-3.5 h-3.5 text-[var(--studio-bronze)] shrink-0 mt-0.5" />
                                <span>{spec}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    <div className="px-6 py-5 border-t border-[var(--studio-border)] bg-[var(--studio-surface-muted-50)] space-y-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <div>
                          <span className="block text-[11px] font-mono uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                            Unit Price
                          </span>
                          <span className="font-mono text-xl font-semibold text-[var(--studio-ink)] tabular-nums">
                            {formatCurrency(
                              product.price,
                              settings.currencyCode,
                              settings.currencySymbol
                            )}
                          </span>
                        </div>
                        {hasDiscount && (
                          <div className="text-right">
                            <span className="block text-[11px] font-mono uppercase tracking-wider text-[var(--studio-ink-subtle)]">
                              Regular
                            </span>
                            <span className="font-mono text-sm text-[var(--studio-ink-subtle)] line-through tabular-nums">
                              {formatCurrency(
                                product.compareAtPrice!,
                                settings.currencyCode,
                                settings.currencySymbol
                              )}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!available || reachedMax}
                          onClick={() => handleAddToBag(product)}
                          className={`btn-studio flex-1 px-4 py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            isJustAdded
                              ? 'bg-[#166534] text-white'
                              : 'bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white'
                          }`}
                        >
                          {isJustAdded ? (
                            <>
                              <Check className="w-4 h-4" />
                              <span>Added to Bag ({inBagQty})</span>
                            </>
                          ) : !available ? (
                            <span>Out of Stock</span>
                          ) : reachedMax ? (
                            <span>Max in Bag ({inBagQty})</span>
                          ) : inBagQty > 0 ? (
                            <>
                              <Plus className="w-4 h-4" />
                              <span>Add Another ({inBagQty} in bag)</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-4 h-4" />
                              <span>Add to Bag</span>
                            </>
                          )}
                        </button>

                        {inBagQty > 0 && (
                          <button
                            type="button"
                            onClick={() => setBagOpen(true)}
                            className="btn-studio px-3.5 py-2.5 border border-[var(--studio-bronze)]/45 bg-[var(--studio-surface)] hover:bg-[#B45309] text-[var(--studio-bronze)] hover:text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            Checkout
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </ScrollColorSection>

      {/* Slide-Over Equipment Order Bag Drawer */}
      <AnimatePresence>
        {bagOpen && (
          <motion.div
            key="equipment-bag-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="equipment-bag-title"
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0 }}
            transition={{ duration: 0.22, ease: STUDIO_EASE }}
            className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
            onClick={() => setBagOpen(false)}
          >
            <motion.div
              initial={prefersReduced ? false : { x: '100%' }}
              animate={{ x: 0 }}
              exit={prefersReduced ? undefined : { x: '100%' }}
              transition={{ duration: 0.28, ease: STUDIO_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-[var(--studio-canvas)] text-[var(--studio-ink)] h-full flex flex-col border-l border-[var(--studio-border-strong)] shadow-2xl"
            >
              {/* Drawer Header */}
              <div className="px-6 py-4 bg-[var(--studio-surface)] border-b border-[var(--studio-border)] flex items-center justify-between gap-4 shrink-0">
                <div>
                  <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[var(--studio-bronze)]">
                    Equipment Order Desk
                  </p>
                  <h3 id="equipment-bag-title" className="font-editorial text-xl font-semibold text-[var(--studio-ink)]">
                    Your Equipment Bag ({totalBagUnits})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setBagOpen(false)}
                  aria-label="Close equipment bag"
                  className="w-10 h-10 flex items-center justify-center border border-[var(--studio-border)] bg-[var(--studio-surface-muted)] hover:bg-[var(--studio-surface-warm)] text-[var(--studio-ink)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {submittedReceipt ? (
                  <div className="bg-[var(--studio-surface)] border border-[var(--studio-success-border)] p-6 space-y-5">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-[var(--studio-success-text)] shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h4 className="font-editorial text-xl font-semibold text-[var(--studio-ink)]">
                          Order Request Received
                        </h4>
                        <p className="text-xs font-mono text-[var(--studio-ink-subtle)]">
                          Ref: {submittedReceipt.orderId} · {submittedReceipt.fulfillmentMethod}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm text-[var(--studio-ink-secondary)] leading-relaxed">
                      Thank you, <strong className="text-[var(--studio-ink)]">{submittedReceipt.customerName}</strong>.
                      Our studio desk has reserved your equipment inquiry and will contact you shortly
                      to confirm availability, payment, and handoff.
                    </p>

                    <div className="border-t border-[var(--studio-border)] pt-4 space-y-2 text-xs">
                      {submittedReceipt.items.map((item) => (
                        <div key={item.productId} className="flex items-center justify-between gap-3">
                          <span className="text-[var(--studio-ink-secondary)]">
                            {item.quantity} × {item.name}
                          </span>
                          <span className="font-mono font-medium text-[var(--studio-ink)] tabular-nums">
                            {formatCurrency(
                              item.unitPrice * item.quantity,
                              settings.currencyCode,
                              settings.currencySymbol
                            )}
                          </span>
                        </div>
                      ))}
                      <div className="border-t border-[var(--studio-border)] pt-2.5 flex items-center justify-between font-semibold text-sm">
                        <span>Estimated Total</span>
                        <span className="font-mono tabular-nums text-[var(--studio-ink)]">
                          {formatCurrency(
                            submittedReceipt.totalAmount,
                            settings.currencyCode,
                            settings.currencySymbol
                          )}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedReceipt(null);
                        setBagOpen(false);
                      }}
                      className="btn-studio w-full py-2.5 px-4 bg-[var(--studio-primary-bg)] hover:bg-[#B45309] text-[var(--studio-primary-text)] hover:text-white text-xs font-semibold cursor-pointer"
                    >
                      Continue Browsing Equipment
                    </button>
                  </div>
                ) : resolvedBagItems.length === 0 ? (
                  <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-8 text-center space-y-3">
                    <ShoppingBag className="w-8 h-8 text-[var(--studio-ink-subtle)] mx-auto" strokeWidth={1.5} />
                    <h4 className="font-editorial text-lg font-semibold text-[var(--studio-ink)]">
                      Your Equipment Bag is Empty
                    </h4>
                    <p className="text-xs text-[var(--studio-ink-muted)] leading-relaxed max-w-xs mx-auto">
                      Add cameras, microphones, wireless transmitters, tripods, or lenses from the
                      catalog to submit a purchase or reservation order.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Bag Items */}
                    <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] divide-y divide-[var(--studio-border)]">
                      {resolvedBagItems.map(({ product, quantity, maxQty, lineTotal }) => (
                        <div key={product.id} className="p-4 flex gap-3.5 items-start">
                          <div className="w-16 h-16 bg-[#141413] shrink-0 overflow-hidden">
                            <MediaFrame
                              src={product.imageUrl}
                              alt={product.name}
                              framing={product.framing}
                              lazy
                              imageVariant="thumb"
                              sizes="64px"
                              width={64}
                              height={64}
                              className="w-full h-full"
                            />
                          </div>

                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--studio-bronze)]">
                                  {product.category}
                                </p>
                                <p className="text-sm font-semibold text-[var(--studio-ink)] truncate">
                                  {product.name}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(product.id)}
                                aria-label={`Remove ${product.name}`}
                                className="text-[var(--studio-ink-subtle)] hover:text-[#DC2626] p-1 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <div className="inline-flex items-center border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)]">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(product.id, -1)}
                                  aria-label={`Decrease ${product.name} quantity`}
                                  className="w-7 h-7 flex items-center justify-center hover:bg-[var(--studio-surface-warm)] cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-8 text-center font-mono text-xs font-semibold tabular-nums">
                                  {quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={quantity >= maxQty}
                                  onClick={() => handleUpdateQty(product.id, 1)}
                                  aria-label={`Increase ${product.name} quantity`}
                                  className="w-7 h-7 flex items-center justify-center hover:bg-[var(--studio-surface-warm)] disabled:opacity-40 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>

                              <span className="font-mono text-sm font-semibold text-[var(--studio-ink)] tabular-nums">
                                {formatCurrency(
                                  lineTotal,
                                  settings.currencyCode,
                                  settings.currencySymbol
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}

                      <div className="p-4 bg-[var(--studio-surface-muted)] flex items-center justify-between">
                        <span className="text-xs font-mono uppercase tracking-wider text-[var(--studio-ink-muted)]">
                          Estimated Order Total
                        </span>
                        <span className="font-mono text-lg font-semibold text-[var(--studio-ink)] tabular-nums">
                          {formatCurrency(
                            subtotalAmount,
                            settings.currencyCode,
                            settings.currencySymbol
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Customer Order Form */}
                    <form
                      onSubmit={handleSubmitOrder}
                      noValidate
                      toolname="submit_equipment_order"
                      tooldescription="Submit an order or pickup reservation for cameras, microphones, tripods, and lenses in the Amani Studio Equipment Bag."
                      className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-5 space-y-4"
                    >
                      <h4 className="font-editorial text-lg font-semibold text-[var(--studio-ink)]">
                        Complete Order Request
                      </h4>

                      <div className="hidden" aria-hidden="true">
                        <label htmlFor="shop_hp_website">Website</label>
                        <input
                          id="shop_hp_website"
                          type="text"
                          tabIndex={-1}
                          value={honeypot}
                          onChange={(e) => setHoneypot(e.target.value)}
                        />
                      </div>

                      {submitError && (
                        <div
                          role="alert"
                          className="flex items-center gap-2 p-3 bg-[var(--studio-error-bg)] border border-[var(--studio-error-border)] text-[var(--studio-error-text)] text-xs"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{submitError}</span>
                        </div>
                      )}

                      <div>
                        <label htmlFor="ord-name" className="block text-xs font-medium text-[var(--studio-ink)] mb-1">
                          Full Name <span className="text-[var(--studio-bronze)]">*</span>
                        </label>
                        <input
                          id="ord-name"
                          type="text"
                          required
                          autoComplete="name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Your name or organization"
                          className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm focus:outline-none focus:border-[var(--studio-bronze)]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label htmlFor="ord-email" className="block text-xs font-medium text-[var(--studio-ink)] mb-1">
                            Email <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="ord-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@domain.com"
                            className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                        <div>
                          <label htmlFor="ord-phone" className="block text-xs font-medium text-[var(--studio-ink)] mb-1">
                            Phone / WhatsApp <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="ord-phone"
                            type="tel"
                            required
                            autoComplete="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+250 ..."
                            className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                      </div>

                      <div>
                        <span className="block text-xs font-medium text-[var(--studio-ink)] mb-1.5">
                          Fulfillment Preference
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {(['Studio Pickup', 'Delivery'] as const).map((method) => (
                            <button
                              key={method}
                              type="button"
                              onClick={() => setFulfillmentMethod(method)}
                              className={`py-2 px-3 border text-xs font-medium cursor-pointer transition-colors ${
                                fulfillmentMethod === method
                                  ? 'border-[var(--studio-primary-bg)] bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                                  : 'border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] hover:border-[var(--studio-bronze)]'
                              }`}
                            >
                              {method}
                            </button>
                          ))}
                        </div>
                      </div>

                      {fulfillmentMethod === 'Delivery' && (
                        <div>
                          <label htmlFor="ord-address" className="block text-xs font-medium text-[var(--studio-ink)] mb-1">
                            Delivery Address / District <span className="text-[var(--studio-bronze)]">*</span>
                          </label>
                          <input
                            id="ord-address"
                            type="text"
                            required
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="Street, building, or city area"
                            className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm focus:outline-none focus:border-[var(--studio-bronze)]"
                          />
                        </div>
                      )}

                      <div>
                        <label htmlFor="ord-notes" className="block text-xs font-medium text-[var(--studio-ink)] mb-1">
                          Additional Notes <span className="text-[var(--studio-ink-subtle)] font-normal">(Optional)</span>
                        </label>
                        <textarea
                          id="ord-notes"
                          rows={2}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Preferred pickup time, invoice details, or lens mount questions..."
                          className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm focus:outline-none focus:border-[var(--studio-bronze)]"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="btn-studio w-full py-3 px-5 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ArrowRight className="w-4 h-4" />
                        )}
                        <span>{submitting ? 'Submitting Order...' : 'Submit Equipment Order'}</span>
                      </button>
                    </form>
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
