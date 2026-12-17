import React from 'react';
import { createPortal } from 'react-dom';
import { X, Image as ImageIcon, Loader2, Sparkles } from 'lucide-react';
import ImageUploadField from '../../../components/common/ImageUploadField';

export default function AddGalleryModal({
    showAddGalleryModal,
    setShowAddGalleryModal,
    newGalleryForm,
    setNewGalleryForm,
    handleAddGalleryPhoto,
    isSubmitting = false,
    labelCls = 'text-[11px] font-bold text-slate-700 uppercase font-headings block mb-1',
    inputCls = 'w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:border-emerald-500 font-body'
}) {
    if (!showAddGalleryModal) return null;

    const CATEGORY_TAGS = [
        { label: '🌾 Crop & Harvest', tag: 'Fresh Crop Harvest' },
        { label: '🍎 Fruit Orchard', tag: 'Fruit Orchard & Trees' },
        { label: '🐄 Livestock & Cattle', tag: 'Livestock & Farm Animals' },
        { label: '🛖 Stay & Clay Hut', tag: 'Eco Farm Stay & Huts' },
        { label: '🎈 Kids Activity', tag: 'Kids Play & Entertainments' },
        { label: '🌅 Farm Sunset View', tag: 'Farm Sunset & Scenic View' }
    ];

    const handleSelectTag = (tag) => {
        setNewGalleryForm({ ...newGalleryForm, caption: tag });
    };

    return createPortal(
        <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl border border-slate-100 space-y-5 text-left animate-scale-up">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center font-bold text-base">
                            <ImageIcon size={18} />
                        </div>
                        <div>
                            <h3 className="text-base font-extrabold text-slate-900 font-headings">Add Farm Visual Tour Photo</h3>
                            <p className="text-[11px] text-slate-400 font-medium">Add photos of your fields, crops, animals, or stays</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowAddGalleryModal(false)}
                        className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleAddGalleryPhoto} className="space-y-4">
                    {/* Photo URL Input using ImageUploadField */}
                    <div>
                        <label className={labelCls}>Photo Image <span className="text-emerald-600 font-bold">*</span></label>
                        <ImageUploadField
                            value={newGalleryForm.url}
                            onChange={(val) => setNewGalleryForm({ ...newGalleryForm, url: val })}
                            inputClassName={inputCls.replace('pl-10', 'px-4')}
                            placeholder="https://images.unsplash.com/photo-..."
                            accentColor="emerald"
                            id="gallery-photo-input"
                        />
                    </div>

                    {/* Quick Category Chips */}
                    <div>
                        <label className={labelCls}>Select Category Tag</label>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {CATEGORY_TAGS.map((cat, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => handleSelectTag(cat.tag)}
                                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all border cursor-pointer active:scale-95 ${
                                        newGalleryForm.caption === cat.tag
                                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-300'
                                    }`}
                                >
                                    {cat.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Photo Caption */}
                    <div>
                        <label className={labelCls}>Caption / Description <span className="text-slate-400 font-normal text-[11px]">(Optional)</span></label>
                        <input
                            type="text"
                            value={newGalleryForm.caption}
                            onChange={(e) => setNewGalleryForm({ ...newGalleryForm, caption: e.target.value })}
                            className={inputCls.replace('pl-10', 'px-4')}
                            placeholder="E.g. Strawberry Harvest, Guest Mud Hut, Sunset View"
                        />
                    </div>

                    {/* Buttons */}
                    <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => setShowAddGalleryModal(false)}
                            className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition-all cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 py-2 rounded-xl text-xs font-bold font-headings shadow-md active:scale-95 cursor-pointer flex items-center gap-1.5"
                        >
                            {isSubmitting ? (
                                <>
                                    <Loader2 size={14} className="animate-spin" />
                                    <span>Saving...</span>
                                </>
                            ) : (
                                '+ Add to Gallery'
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
}
