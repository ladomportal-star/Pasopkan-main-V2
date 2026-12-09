import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ArrowLeft, User, CheckCircle2, Mail, Phone, Lock, Loader2, Undo2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { DateInputDDMMYYYY } from '../components/DateInputDDMMYYYY';
import SEO from '../components/SEO';
import { prepareProfilePhoto } from '../lib/profilePhoto';
import { displayLaoPhone } from '../lib/phone';

const translations = {
  en: {
    editProfile: 'Edit Profile',
    subtitle: 'Update your photo and personal details.',
    backToAccount: 'Back to Account',
    changePhoto: 'Change photo',
    addPhoto: 'Add photo',
    photoHint: 'JPG, PNG or WebP.',
    newPhotoPending: 'New photo selected. Save to apply it.',
    undo: 'Undo',
    preparingPhoto: 'Preparing photo...',
    personalInfo: 'Personal information',
    firstName: 'First name',
    lastName: 'Last name',
    firstNamePlaceholder: 'e.g. Somchai',
    lastNamePlaceholder: 'e.g. Phommachanh',
    gender: 'Gender',
    male: 'Male',
    female: 'Female',
    other: 'Other',
    dateOfBirth: 'Date of birth',
    signInDetails: 'Sign-in details',
    signInHint: 'These are linked to how you sign in, so they can’t be changed here.',
    email: 'Email',
    phone: 'Phone number',
    noEmail: 'No email on this account',
    noPhone: 'No phone number on this account',
    cancel: 'Cancel',
    saveChanges: 'Save changes',
    saving: 'Saving...',
    saved: 'Saved',
    noChanges: 'No changes to save',
    successMessage: 'Profile updated',
    saveFailed: 'Could not save your profile: ',
    photoFailed: 'Could not use this photo.',
  },
  lo: {
    editProfile: 'ແກ້ໄຂໂປຣໄຟລ໌',
    subtitle: 'ອັບເດດຮູບ ແລະ ຂໍ້ມູນສ່ວນຕົວຂອງທ່ານ.',
    backToAccount: 'ກັບໄປທີ່ບັນຊີ',
    changePhoto: 'ປ່ຽນຮູບ',
    addPhoto: 'ເພີ່ມຮູບ',
    photoHint: 'JPG, PNG ຫຼື WebP.',
    newPhotoPending: 'ເລືອກຮູບໃໝ່ແລ້ວ. ກົດບັນທຶກເພື່ອໃຊ້ຮູບນີ້.',
    undo: 'ຍົກເລີກຮູບ',
    preparingPhoto: 'ກຳລັງກະກຽມຮູບ...',
    personalInfo: 'ຂໍ້ມູນສ່ວນຕົວ',
    firstName: 'ຊື່',
    lastName: 'ນາມສະກຸນ',
    firstNamePlaceholder: 'ເຊັ່ນ: ສົມໃຈ',
    lastNamePlaceholder: 'ເຊັ່ນ: ພົມມະຈັນ',
    gender: 'ເພດ',
    male: 'ຊາຍ',
    female: 'ຍິງ',
    other: 'ອື່ນໆ',
    dateOfBirth: 'ວັນເດືອນປີເກີດ',
    signInDetails: 'ຂໍ້ມູນເຂົ້າສູ່ລະບົບ',
    signInHint: 'ຂໍ້ມູນນີ້ເຊື່ອມກັບວິທີເຂົ້າສູ່ລະບົບຂອງທ່ານ, ຈຶ່ງປ່ຽນຢູ່ນີ້ບໍ່ໄດ້.',
    email: 'ອີເມວ',
    phone: 'ເບີໂທ',
    noEmail: 'ບັນຊີນີ້ບໍ່ມີອີເມວ',
    noPhone: 'ບັນຊີນີ້ບໍ່ມີເບີໂທ',
    cancel: 'ຍົກເລີກ',
    saveChanges: 'ບັນທຶກການປ່ຽນແປງ',
    saving: 'ກຳລັງບັນທຶກ...',
    saved: 'ບັນທຶກແລ້ວ',
    noChanges: 'ຍັງບໍ່ມີການປ່ຽນແປງ',
    successMessage: 'ອັບເດດໂປຣໄຟລ໌ແລ້ວ',
    saveFailed: 'ບັນທຶກໂປຣໄຟລ໌ບໍ່ສຳເລັດ: ',
    photoFailed: 'ໃຊ້ຮູບນີ້ບໍ່ໄດ້.',
  },
};

type Gender = 'male' | 'female' | 'other' | '';
interface ProfileForm {
  firstName: string;
  lastName: string;
  gender: Gender;
  dateOfBirth: string;
}

const inputClass =
  'w-full h-11 bg-white border border-gray-200 rounded-xl px-3.5 text-sm text-adv-slate font-medium placeholder:text-gray-400 focus:outline-none focus:border-adv-orange focus:ring-4 focus:ring-adv-orange/10 transition-all';
const labelClass = 'block text-sm font-semibold text-gray-700 mb-1.5';

export default function EditProfile() {
  const navigate = useNavigate();
  const { lang } = useLanguage();
  const { user, syncProfileToSupabase } = useAuth();
  const t = translations[lang];
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [isPreparingPhoto, setIsPreparingPhoto] = useState(false);
  const profilePic = pendingPhoto || user?.avatar || null;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<ProfileForm>({ firstName: '', lastName: '', gender: '', dateOfBirth: '' });
  const [initial, setInitial] = useState<ProfileForm | null>(null);

  // Load the backend-synced profile once. The account object is refreshed in the background
  // (for example when the photo link is renewed), which must not wipe what is being typed.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!user || loadedFor.current === user.id) return;
    loadedFor.current = user.id;
    const loaded: ProfileForm = {
      firstName: user.firstName || '',
      lastName: user.lastName || '',
      gender: (user.gender as Gender | undefined) || '',
      dateOfBirth: user.dateOfBirth || '',
    };
    setFormData(loaded);
    setInitial(loaded);
  }, [user]);

  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isDirty =
    !!pendingPhoto ||
    (!!initial &&
      (formData.firstName.trim() !== initial.firstName.trim() ||
        formData.lastName.trim() !== initial.lastName.trim() ||
        formData.gender !== initial.gender ||
        formData.dateOfBirth !== initial.dateOfBirth));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsPreparingPhoto(true);
    setSaveError(null);
    try {
      setPendingPhoto(await prepareProfilePhoto(file));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t.photoFailed);
    } finally {
      setIsPreparingPhoto(false);
      e.target.value = '';
    }
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    // Names cannot contain digits.
    setFormData((prev) => ({ ...prev, [name]: value.replace(/[0-9]/g, '') }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload = {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        gender: formData.gender,
        dateOfBirth: formData.dateOfBirth,
        dob: formData.dateOfBirth,
      };
      await syncProfileToSupabase({ ...payload, ...(pendingPhoto ? { profilePic: pendingPhoto } : {}) });
      setPendingPhoto(null);
      setShowSuccess(true);
      setTimeout(() => navigate('/account'), 1500);
    } catch (err) {
      console.error(err);
      setSaveError(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const displayName = [formData.firstName.trim(), formData.lastName.trim()].filter(Boolean).join(' ');
  const contactLine = user?.email || (user?.phone ? displayLaoPhone(user.phone) : '');
  const genderOptions: { value: Exclude<Gender, ''>; label: string }[] = [
    { value: 'male', label: t.male },
    { value: 'female', label: t.female },
    { value: 'other', label: t.other },
  ];

  return (
    <div className="min-h-screen bg-[#F9FAFB] pt-4 pb-24 md:py-8">
      <SEO title={t.editProfile} description="Update your personal details, name, and profile picture on Pasopkan." noindex={true} />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 -ml-1 px-1 py-1 rounded-lg text-gray-500 hover:text-adv-slate transition-colors mb-4 group cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          <span className="font-semibold text-sm">{t.backToAccount}</span>
        </button>

        <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-adv-slate">{t.editProfile}</h1>
        <p className="mt-1 text-sm text-gray-500">{t.subtitle}</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          {saveError && (
            <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <p>
                {t.saveFailed}
                {saveError}
              </p>
            </div>
          )}

          {/* Photo and name */}
          <section className="bg-white border border-gray-100 rounded-3xl p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isPreparingPhoto || isSaving}
                aria-label={profilePic ? t.changePhoto : t.addPhoto}
                className="relative group shrink-0 rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-adv-orange/30"
              >
                <div
                  className={`w-24 h-24 rounded-full overflow-hidden flex items-center justify-center bg-orange-50 text-adv-orange ring-4 ${
                    pendingPhoto ? 'ring-adv-orange/40' : 'ring-gray-100'
                  }`}
                >
                  {profilePic ? (
                    <img src={profilePic} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-10 h-10" />
                  )}
                </div>
                <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Camera className="w-6 h-6 text-white" />
                </div>
                {isPreparingPhoto && (
                  <div className="absolute inset-0 rounded-full bg-white/70 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 text-adv-orange animate-spin" />
                  </div>
                )}
                <span className="absolute bottom-0.5 right-0.5 w-8 h-8 rounded-full bg-adv-orange border-[3px] border-white flex items-center justify-center shadow-sm">
                  <Camera className="w-3.5 h-3.5 text-white" />
                </span>
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
              />

              <div className="min-w-0 flex-1 text-center sm:text-left">
                <p className="text-lg font-bold text-adv-slate truncate">{displayName || t.editProfile}</p>
                {contactLine && <p className="text-sm text-gray-500 truncate">{contactLine}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isPreparingPhoto || isSaving}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-gray-200 text-sm font-semibold text-adv-slate hover:border-adv-orange hover:text-adv-orange transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Camera className="w-4 h-4" />
                    {profilePic ? t.changePhoto : t.addPhoto}
                  </button>
                  {pendingPhoto && (
                    <button
                      type="button"
                      onClick={() => setPendingPhoto(null)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-sm font-semibold text-gray-500 hover:text-adv-slate hover:bg-gray-100 transition-colors cursor-pointer"
                    >
                      <Undo2 className="w-4 h-4" />
                      {t.undo}
                    </button>
                  )}
                </div>
                <p className={`mt-2 text-xs ${pendingPhoto ? 'font-semibold text-adv-orange' : 'text-gray-400'}`} aria-live="polite">
                  {isPreparingPhoto ? t.preparingPhoto : pendingPhoto ? t.newPhotoPending : t.photoHint}
                </p>
              </div>
            </div>
          </section>

          {/* Personal information */}
          <section className="bg-white border border-gray-100 rounded-3xl p-5 sm:p-6 shadow-sm">
            <h2 className="text-base font-bold text-adv-slate mb-4">{t.personalInfo}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="firstName" className={labelClass}>{t.firstName}</label>
                <input
                  type="text"
                  id="firstName"
                  name="firstName"
                  autoComplete="given-name"
                  maxLength={100}
                  placeholder={t.firstNamePlaceholder}
                  value={formData.firstName}
                  onChange={handleNameChange}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="lastName" className={labelClass}>{t.lastName}</label>
                <input
                  type="text"
                  id="lastName"
                  name="lastName"
                  autoComplete="family-name"
                  maxLength={100}
                  placeholder={t.lastNamePlaceholder}
                  value={formData.lastName}
                  onChange={handleNameChange}
                  className={inputClass}
                />
              </div>

              <fieldset>
                <legend className={labelClass}>{t.gender}</legend>
                <div role="radiogroup" aria-label={t.gender} className="grid grid-cols-3 gap-1 p-1 h-11 rounded-xl bg-gray-100">
                  {genderOptions.map((option) => {
                    const selected = formData.gender === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setFormData((prev) => ({ ...prev, gender: option.value }))}
                        className={`rounded-lg text-sm font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-adv-orange/40 ${
                          selected ? 'bg-white text-adv-orange shadow-sm' : 'text-gray-500 hover:text-adv-slate'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div>
                <label htmlFor="dateOfBirth" className={labelClass}>{t.dateOfBirth}</label>
                <DateInputDDMMYYYY
                  id="dateOfBirth"
                  value={formData.dateOfBirth}
                  onChange={(val) => setFormData((prev) => ({ ...prev, dateOfBirth: val }))}
                  placeholder="DD/MM/YYYY"
                  lang={lang}
                  maxDate={new Date()}
                  className="[&_input]:h-11 [&_input]:text-sm [&_input]:font-medium [&_input]:px-3.5"
                />
              </div>
            </div>
          </section>

          {/* Sign-in details (read-only) */}
          <section className="bg-white border border-gray-100 rounded-3xl p-5 sm:p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-adv-slate">{t.signInDetails}</h2>
              <Lock className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
            </div>
            <p className="mt-1 text-xs text-gray-500 leading-relaxed">{t.signInHint}</p>
            <dl className="mt-4 divide-y divide-gray-100 rounded-2xl border border-gray-100 bg-gray-50/60">
              {[
                { icon: Mail, label: t.email, value: user?.email, empty: t.noEmail },
                { icon: Phone, label: t.phone, value: user?.phone ? displayLaoPhone(user.phone) : '', empty: t.noPhone },
              ].map(({ icon: Icon, label, value, empty }) => (
                <div key={label} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-9 h-9 rounded-xl bg-white border border-gray-100 flex items-center justify-center text-gray-500 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-gray-500">{label}</dt>
                    <dd className={`text-sm break-all ${value ? 'font-semibold text-adv-slate' : 'text-gray-400'}`}>{value || empty}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </section>

          {/* Actions: stay in reach above the phone's bottom bar */}
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-4 z-20">
            <div className="flex items-center justify-end gap-2.5 rounded-2xl bg-white/90 backdrop-blur-md border border-gray-100 shadow-lg shadow-black/5 p-2.5 sm:p-3">
              <p className="hidden sm:block mr-auto pl-1 text-xs text-gray-400">{isDirty ? '' : t.noChanges}</p>
              <button
                type="button"
                onClick={() => navigate('/account')}
                className="h-11 px-4 sm:px-6 rounded-xl border border-gray-200 bg-white text-adv-slate font-semibold text-sm hover:bg-gray-50 transition-colors cursor-pointer shrink-0"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={!isDirty || isSaving || isPreparingPhoto || showSuccess}
                className="h-11 flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 sm:px-7 rounded-xl bg-adv-orange text-white font-bold text-sm hover:bg-orange-600 transition-colors shadow-sm shadow-orange-500/20 cursor-pointer disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-500 disabled:shadow-none"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : showSuccess ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : null}
                {isSaving ? t.saving : showSuccess ? t.saved : t.saveChanges}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Success toast */}
      <AnimatePresence>
        {showSuccess && (
          <div className="fixed bottom-24 sm:bottom-12 left-1/2 -translate-x-1/2 z-[300] w-full max-w-sm px-6 pointer-events-none">
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}
              className="p-4 rounded-2xl shadow-2xl flex items-center gap-3 border border-emerald-100 bg-white text-adv-slate"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <span className="font-bold text-sm">{t.successMessage}</span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
