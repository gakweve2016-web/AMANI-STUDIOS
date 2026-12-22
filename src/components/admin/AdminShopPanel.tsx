import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Image as ImageIcon,
  Package,
  Plus,
  Save,
  ShoppingBag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getAspectClassForOrientation, normalizeMediaFraming } from '../../lib/mediaFraming';
import { formatCurrency, formatTimestamp } from '../../lib/validation';
import type { ProductItem, ProductOrder, ProductOrderStatus } from '../../types/cms';
import { MediaFrame } from '../MediaFrame';
import { MediaFramingControls } from './MediaFramingControls';
import { MediaPickerModal } from './MediaPickerModal';

interface AdminShopPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const PRODUCT_CATEGORIES = [
  'Cameras',
  'Microphones',
  'Wireless Microphones',
  'Tripods',
  'Camera Lenses',
  'Studio Lighting & Accessories',
];

const ORDER_STATUSES: ProductOrderStatus[] = [
  'Pending',
  'Confirmed',
  'Ready',
  'Completed',
  'Cancelled',
];

function orderStatusBadge(status: ProductOrderStatus): string {
  if (status === 'Confirmed') {
    return 'text-[var(--studio-success-text)] bg-[var(--studio-success-bg)] border-[var(--studio-success-border)]';
  }
  if (status === 'Ready') {
    return 'text-[#0F766E] dark:text-[#5EEAD4] bg-[#CCFBF1] dark:bg-[#134E4A]/45 border-[#99F6E4] dark:border-[#14B8A6]/40';
  }
  if (status === 'Completed') {
    return 'text-[var(--studio-info-text)] bg-[var(--studio-info-bg)] border-[var(--studio-info-border)]';
  }
  if (status === 'Cancelled') {
    return 'text-[var(--studio-error-text)] bg-[var(--studio-error-bg)] border-[var(--studio-error-border)]';
  }
  return 'text-[var(--studio-warning-text)] bg-[var(--studio-warning-bg)] border-[var(--studio-warning-border)]';
}

function extractErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) return '';
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (typeof parsed?.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim();
    }
  } catch {
    // Plain error message
  }
  return err.message.trim();
}

export function AdminShopPanel({ onNotify }: AdminShopPanelProps) {
  const {
    products,
    productOrders,
    settings,
    adminRole,
    saveProduct,
    deleteProduct,
    updateProductOrderStatus,
    deleteProductOrder,
    uploadMediaFiles,
  } = useCms();

  const canManageOrdersAndDelete = adminRole === 'owner' || adminRole === 'admin';
  const [subTab, setSubTab] = useState<'catalog' | 'orders'>('catalog');

  // Product Editor State
  const [editing, setEditing] = useState<ProductItem | null>(null);
  const [specsText, setSpecsText] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const productPhotoInputRef = useRef<HTMLInputElement>(null);

  // Order Management State
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | ProductOrderStatus>('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<ProductOrder | null>(null);
  const [orderNotesDraft, setOrderNotesDraft] = useState('');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<ProductOrder | null>(null);

  useEffect(() => {
    if (!canManageOrdersAndDelete && subTab === 'orders') {
      setSubTab('catalog');
    }
  }, [canManageOrdersAndDelete, subTab]);

  useEffect(() => {
    if ((!editing && !selectedOrder && !confirmDeleteOrder) || pickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDeleteOrder) setConfirmDeleteOrder(null);
        else if (selectedOrder) setSelectedOrder(null);
        else if (editing) setEditing(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, selectedOrder, confirmDeleteOrder, pickerOpen]);

  const openProductEditor = (prod: ProductItem) => {
    setEditing({ ...prod });
    setSpecsText((prod.specs || []).join('\n'));
  };

  const handleSaveProduct = async () => {
    if (!editing) return;
    if (editing.name.trim().length < 2 || editing.category.trim().length < 2) {
      onNotify('error', 'Product name and category are required.');
      return;
    }
    if (editing.shortDescription.trim().length < 2) {
      onNotify('error', 'Please enter a short description.');
      return;
    }
    setSavingProduct(true);
    try {
      await saveProduct({
        ...editing,
        name: editing.name.trim(),
        category: editing.category.trim(),
        shortDescription: editing.shortDescription.trim(),
        specs: specsText
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 12),
      });
      onNotify('success', `Equipment item "${editing.name}" saved.`);
      setEditing(null);
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to save product: ${detail}` : 'Failed to save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const filteredOrders = useMemo(() => {
    return productOrders.filter((order) => {
      if (orderStatusFilter !== 'All' && order.status !== orderStatusFilter) return false;
      if (!orderSearch.trim()) return true;
      const q = orderSearch.toLowerCase();
      return (
        order.customerName.toLowerCase().includes(q) ||
        order.email.toLowerCase().includes(q) ||
        order.phone.toLowerCase().includes(q) ||
        order.items.some((item) => item.name.toLowerCase().includes(q))
      );
    });
  }, [productOrders, orderStatusFilter, orderSearch]);

  const pendingOrdersCount = useMemo(
    () => productOrders.filter((o) => o.status === 'Pending').length,
    [productOrders]
  );

  const handleOrderStatusChange = async (order: ProductOrder, nextStatus: ProductOrderStatus) => {
    setBusyOrderId(order.id);
    try {
      const nextNotes = selectedOrder?.id === order.id ? orderNotesDraft : order.adminNotes;
      await updateProductOrderStatus(order.id, nextStatus, nextNotes);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder({ ...order, status: nextStatus, adminNotes: nextNotes });
      }
      onNotify('success', `Order marked as ${nextStatus}.`);
    } catch (err) {
      const detail = extractErrorMessage(err);
      onNotify('error', detail ? `Failed to update order: ${detail}` : 'Failed to update order.');
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Sub-tab Switcher */}
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--studio-ink)]">
            Equipment Shop &amp; Customer Orders
          </h2>
          <p className="text-xs text-[var(--studio-ink-subtle)] mt-0.5">
            Manage cameras, microphones, wireless transmitters, tripods, and lenses available for sale and track incoming purchase requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer border ${
              subTab === 'catalog'
                ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] border-[var(--studio-primary-bg)]'
                : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] border-[var(--studio-border-strong)] hover:text-[var(--studio-ink)]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Equipment Catalog ({products.length})</span>
          </button>
          {canManageOrdersAndDelete && (
            <button
              type="button"
              onClick={() => setSubTab('orders')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer border ${
                subTab === 'orders'
                  ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] border-[var(--studio-primary-bg)]'
                  : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] border-[var(--studio-border-strong)] hover:text-[var(--studio-ink)]'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>
                Orders ({productOrders.length}
                {pendingOrdersCount > 0 ? ` · ${pendingOrdersCount} Pending` : ''})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tab 1: Equipment Catalog */}
      {subTab === 'catalog' && (
        <div className="space-y-5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                openProductEditor({
                  id: '',
                  name: '',
                  category: 'Cameras',
                  shortDescription: '',
                  specs: [],
                  price: 0,
                  compareAtPrice: undefined,
                  inStock: true,
                  stockQuantity: 1,
                  mediaId: '',
                  imageUrl: '',
                  altText: '',
                  published: true,
                  order: products.length + 1,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Equipment Product
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {products.map((prod) => (
              <div key={prod.id} className="bg-[var(--studio-surface)] border border-[var(--studio-border)] flex flex-col justify-between">
                <div>
                  <div
                    className={`${getAspectClassForOrientation(
                      prod.framing?.orientation,
                      'aspect-[4/3]'
                    )} bg-[#141413] overflow-hidden`}
                  >
                    <MediaFrame
                      src={prod.imageUrl}
                      alt={prod.altText || prod.name}
                      framing={prod.framing}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="p-4 space-y-1.5">
                    <p className="text-[11px] font-mono text-[var(--studio-ink-subtle)] tabular-nums">
                      {prod.category} · {prod.inStock ? 'In Stock' : 'Out of Stock'} ·{' '}
                      {prod.published ? 'Published' : 'Draft'}
                    </p>
                    <h3 className="text-base font-semibold text-[var(--studio-ink)]">{prod.name}</h3>
                    <p className="font-mono text-sm font-semibold text-[var(--studio-bronze)] tabular-nums">
                      {formatCurrency(prod.price, settings.currencyCode, settings.currencySymbol)}
                    </p>
                    <p className="text-xs text-[var(--studio-ink-muted)] line-clamp-2">{prod.shortDescription}</p>
                  </div>
                </div>
                <div className="px-4 py-3 border-t border-[var(--studio-border)] flex justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => openProductEditor(prod)}
                    className="font-medium text-[var(--studio-bronze)] cursor-pointer"
                  >
                    Edit Equipment
                  </button>
                  {canManageOrdersAndDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteProduct(prod.id);
                        onNotify('success', `Product "${prod.name}" deleted.`);
                      }}
                      className="text-[#DC2626] dark:text-[#F87171] cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Orders Management */}
      {subTab === 'orders' && canManageOrdersAndDelete && (
        <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[var(--studio-border)]">
            <div className="flex flex-wrap items-center gap-1">
              {(['All', ...ORDER_STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    orderStatusFilter === st
                      ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                      : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search customer, email, or product..."
              className="px-3 py-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs w-full md:w-64"
            />
          </div>

          {filteredOrders.length === 0 ? (
            <p className="text-sm text-[var(--studio-ink-subtle)] py-8 text-center">
              No equipment orders match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--studio-border)] text-[var(--studio-ink-subtle)] font-mono uppercase">
                    <th className="py-2.5 pr-4">Customer</th>
                    <th className="py-2.5 pr-4">Items</th>
                    <th className="py-2.5 pr-4">Fulfillment</th>
                    <th className="py-2.5 pr-4">Total</th>
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--studio-border)]">
                  {filteredOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-[var(--studio-surface-muted-50)]">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-[var(--studio-ink)]">{order.customerName}</p>
                        <p className="text-[var(--studio-ink-subtle)]">{order.phone}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <p className="text-[var(--studio-ink)]">
                          {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-[var(--studio-ink-muted)]">{order.fulfillmentMethod}</td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[var(--studio-ink)] tabular-nums">
                        {formatCurrency(
                          order.totalAmount,
                          settings.currencyCode,
                          settings.currencySymbol
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[var(--studio-ink-subtle)] whitespace-nowrap">
                        {formatTimestamp(order.createdAt)}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-block px-2 py-0.5 border text-[11px] font-medium ${orderStatusBadge(
                            order.status
                          )}`}
                        >
                          {order.status}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(order);
                              setOrderNotesDraft(order.adminNotes || '');
                            }}
                            aria-label="Inspect order details"
                            className="p-1.5 border border-[var(--studio-border-strong)] text-[var(--studio-ink)] hover:bg-[var(--studio-surface-muted)] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOrder(order)}
                            aria-label="Delete order"
                            className="p-1.5 border border-[var(--studio-error-border)] text-[var(--studio-error-text)] hover:bg-[var(--studio-error-bg)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Product Edit Modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--studio-border)] pb-3">
              <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
                {editing.id ? 'Edit Equipment Product' : 'New Equipment Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Product Name *</label>
                <input
                  type="text"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="4K Cinema & Hybrid Camera Body"
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Category *</label>
                <input
                  list="amani-product-categories"
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  placeholder="Cameras"
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
                />
                <datalist id="amani-product-categories">
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">
                  Price ({settings.currencyCode}) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.price}
                  onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">
                  Compare-at Price ({settings.currencyCode})
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.compareAtPrice ?? ''}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      compareAtPrice: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  placeholder="Optional"
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Stock Quantity</label>
                <input
                  type="number"
                  min={0}
                  value={editing.stockQuantity ?? 1}
                  onChange={(e) =>
                    setEditing({ ...editing, stockQuantity: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div>
                <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Display Order</label>
                <input
                  type="number"
                  value={editing.order}
                  onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--studio-ink)] pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.inStock}
                  onChange={(e) => setEditing({ ...editing, inStock: e.target.checked })}
                />
                <span>Available in Stock</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--studio-ink)] pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editing.published}
                  onChange={(e) => setEditing({ ...editing, published: e.target.checked })}
                />
                <span>Published on Storefront</span>
              </label>
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Short Description *</label>
              <textarea
                rows={2}
                value={editing.shortDescription}
                onChange={(e) => setEditing({ ...editing, shortDescription: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">
                Technical Specifications (One item per line, up to 12)
              </label>
              <textarea
                rows={4}
                value={specsText}
                onChange={(e) => setSpecsText(e.target.value)}
                placeholder={'4K 120fps / 6K RAW internal capture\nDual XLR mini inputs\n15-stop dynamic range'}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Product Image Alt Text</label>
              <input
                type="text"
                value={editing.altText}
                onChange={(e) => setEditing({ ...editing, altText: e.target.value })}
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] text-sm"
              />
            </div>

            <div className="border-t border-[var(--studio-border)] pt-4 space-y-4">
              <input
                ref={productPhotoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file || !editing) return;
                  setUploadingPhoto(true);
                  try {
                    const created = await uploadMediaFiles([file], 'Products');
                    const asset = created[0];
                    if (asset) {
                      setEditing((prev) =>
                        prev
                          ? {
                              ...prev,
                              mediaId: asset.id,
                              imageUrl: asset.url,
                              altText: asset.altText || prev.altText || prev.name,
                              framing: normalizeMediaFraming(asset.framing),
                            }
                          : null
                      );
                      onNotify('success', 'Product photo uploaded. Save Equipment to publish it.');
                    }
                  } catch (err) {
                    const detail = extractErrorMessage(err);
                    onNotify('error', detail ? `Failed to upload product photo: ${detail}` : 'Failed to upload product photo.');
                  } finally {
                    setUploadingPhoto(false);
                    if (productPhotoInputRef.current) productPhotoInputRef.current.value = '';
                  }
                }}
              />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-medium text-[var(--studio-ink)]">Product Photo</span>
                  <span className="text-[11px] text-[var(--studio-ink-subtle)]">
                    Upload a new photograph, pick from the Media Library, or remove the current photo.
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => productPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingPhoto ? 'Uploading...' : editing.imageUrl ? 'Replace Photo' : 'Upload Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-muted)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> Library
                  </button>
                  {editing.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing({ ...editing, mediaId: '', imageUrl: '', framing: undefined })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--studio-error-border)] text-[var(--studio-error-text)] hover:bg-[var(--studio-error-bg)] text-xs font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  )}
                </div>
              </div>

              {editing.imageUrl ? (
                <MediaFramingControls
                  imageUrl={editing.imageUrl}
                  alt={editing.altText || editing.name}
                  value={editing.framing}
                  defaultAspectClass="aspect-[4/3]"
                  onChange={(framing) => setEditing({ ...editing, framing })}
                />
              ) : (
                <div className="p-4 border border-dashed border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-xs text-[var(--studio-ink-subtle)] text-center">
                  No product photo selected.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[var(--studio-border)]">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingProduct}
                onClick={handleSaveProduct}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingProduct ? 'Saving...' : 'Save Equipment'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between border-b border-[var(--studio-border)] pb-3">
              <div>
                <p className="text-[11px] font-mono uppercase text-[var(--studio-bronze)]">Equipment Order</p>
                <h3 className="text-lg font-semibold text-[var(--studio-ink)]">
                  {selectedOrder.customerName}
                </h3>
                <p className="text-xs text-[var(--studio-ink-subtle)]">
                  {selectedOrder.email} · {selectedOrder.phone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] p-4">
              <div className="flex justify-between">
                <span className="text-[var(--studio-ink-subtle)]">Fulfillment:</span>
                <span className="font-medium text-[var(--studio-ink)]">{selectedOrder.fulfillmentMethod}</span>
              </div>
              {selectedOrder.deliveryAddress && (
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--studio-ink-subtle)] shrink-0">Address:</span>
                  <span className="font-medium text-[var(--studio-ink)] text-right">
                    {selectedOrder.deliveryAddress}
                  </span>
                </div>
              )}
              {selectedOrder.notes && (
                <div className="pt-1 border-t border-[var(--studio-border)]">
                  <span className="text-[var(--studio-ink-subtle)] block mb-0.5">Customer Notes:</span>
                  <p className="text-[var(--studio-ink)]">{selectedOrder.notes}</p>
                </div>
              )}
            </div>

            <div className="border border-[var(--studio-border)] divide-y divide-[var(--studio-border)] text-xs">
              {selectedOrder.items.map((item) => (
                <div key={item.productId} className="p-3 flex items-center justify-between gap-3 text-[var(--studio-ink)]">
                  <span>
                    {item.quantity} × {item.name}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatCurrency(
                      item.unitPrice * item.quantity,
                      settings.currencyCode,
                      settings.currencySymbol
                    )}
                  </span>
                </div>
              ))}
              <div className="p-3 bg-[var(--studio-surface-muted)] flex items-center justify-between font-semibold text-sm text-[var(--studio-ink)]">
                <span>Order Total</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(
                    selectedOrder.totalAmount,
                    settings.currencyCode,
                    settings.currencySymbol
                  )}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--studio-ink-muted)] mb-1">Admin Fulfillment Notes</label>
              <textarea
                rows={2}
                value={orderNotesDraft}
                onChange={(e) => setOrderNotesDraft(e.target.value)}
                placeholder="Payment status, serial numbers reserved, pickup time..."
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs"
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-[var(--studio-border)]">
              <p className="text-xs font-medium text-[var(--studio-ink)]">Update Order Status</p>
              <div className="flex flex-wrap gap-2">
                {ORDER_STATUSES.map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={busyOrderId === selectedOrder.id}
                    onClick={() => handleOrderStatusChange(selectedOrder, status)}
                    className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer disabled:opacity-60 ${
                      selectedOrder.status === status
                        ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] border-[var(--studio-primary-bg)]'
                        : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-secondary)] border-[var(--studio-border-strong)] hover:border-[var(--studio-bronze)]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Order Confirm */}
      {confirmDeleteOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-sm w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Delete Order Record?</h3>
            <p className="text-xs text-[var(--studio-ink-muted)]">
              Permanently remove the equipment order from{' '}
              <strong className="text-[var(--studio-ink)]">{confirmDeleteOrder.customerName}</strong>? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOrder(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteProductOrder(confirmDeleteOrder.id);
                  if (selectedOrder?.id === confirmDeleteOrder.id) setSelectedOrder(null);
                  setConfirmDeleteOrder(null);
                  onNotify('success', 'Order record deleted.');
                }}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
              >
                Delete Order
              </button>
            </div>
          </div>
        </div>
      )}

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        defaultCategory="Studio Equipment"
        onSelect={(asset) => {
          if (!editing) return;
          setEditing({
            ...editing,
            mediaId: asset.id,
            imageUrl: asset.url,
            altText: editing.altText || asset.altText || asset.filename,
            framing: asset.framing ? normalizeMediaFraming(asset.framing) : editing.framing,
          });
        }}
      />
    </div>
  );
}
