import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ArrowLeft, User, CheckCircle2, Mail, Phone, Lock, Loader2, Undo2, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { DateInputDDMMYYYY } from '../components/DateInputDDMMYYYY';
import SEO from '../components/SEO';
import { prepareProfilePhoto } from '../lib/profilePhoto';
import { displayLaoPhone, isValidLaoMobilePhone, normalizeLaoPhone } from '../lib/phone';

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
    signInDetails: 'Email & phone',
    email: 'Email',
    contactHint: 'You can change this once every 30 days.',
    contactLockedUntil: 'You changed this recently. You can change it again on {date}.',
    contactEditWarning: 'After you save, you can’t change this again for 30 days.',
    invalidPhone: 'Use a Lao mobile number such as 020 5555 5555.',
    invalidEmail: 'Enter a valid email address.',
    phonePlaceholder: '020 XXXX XXXX',
    emailPlaceholder: 'name@example.com',
    phone: 'Phone number',
    usedToSignIn: 'Used to sign in',
    emailLockedHint: 'This is the email you sign in with, so it can’t be changed.',
    phoneLockedHint: 'This is the number you sign in with. To use a different number, sign out and sign in with the new number next time.',
    noSignInId: 'Not available',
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
    signInDetails: 'ອີເມວ ແລະ ເບີໂທ',
    email: 'ອີເມວ',
    contactHint: 'ປ່ຽນໄດ້ 1 ຄັ້ງທຸກໆ 30 ມື້.',
    contactLockedUntil: 'ທ່ານຫາກໍ່ປ່ຽນຂໍ້ມູນນີ້. ປ່ຽນໄດ້ອີກໃນວັນທີ {date}.',
    contactEditWarning: 'ຫຼັງຈາກບັນທຶກ, ທ່ານຈະປ່ຽນຂໍ້ມູນນີ້ອີກບໍ່ໄດ້ພາຍໃນ 30 ມື້.',
    invalidPhone: 'ກະລຸນາໃສ່ເບີມືຖືລາວ ເຊັ່ນ 020 5555 5555.',
    invalidEmail: 'ກະລຸນາໃສ່ອີເມວໃຫ້ຖືກຕ້ອງ.',
    phonePlaceholder: '020 XXXX XXXX',
    emailPlaceholder: 'name@example.com',
    phone: 'ເບີໂທ',
    usedToSignIn: 'ໃຊ້ເຂົ້າສູ່ລະບົບ',
    emailLockedHint: 'ນີ້ແມ່ນອີເມວທີ່ທ່ານໃຊ້ເຂົ້າສູ່ລະບົບ, ຈຶ່ງປ່ຽນບໍ່ໄດ້.',
    phoneLockedHint: 'ນີ້ແມ່ນເບີທີ່ທ່ານໃຊ້ເຂົ້າສູ່ລະບົບ. ຖ້າຕ້ອງການໃຊ້ເບີໃໝ່, ໃຫ້ອອກຈາກລະບົບ ແລ້ວເຂົ້າສູ່ລະບົບດ້ວຍເບີໃໝ່ໃນຄັ້ງຕໍ່ໄປ.',
    noSignInId: 'ບໍ່ມີຂໍ້ມູນ',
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
  /** The contact detail that is not the sign-in identity: phone for email users, email for phone users. */
  contact: string;
}

const CONTACT_CHANGE_MS = 30 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const formatDay = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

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

  const [formData, setFormData] = useState<ProfileForm>({ firstName: '', lastName: '', gender: '', dateOfBirth: '', contact: '' });
  const [initial, setInitial] = useState<ProfileForm | null>(null);

  // The sign-in identity is fixed: a phone sign-in is tied to that number, an
  // email/Google sign-in to that email. The other one is a contact detail the user can
  // change once every 30 days (the server enforces the wait too).
  const provider = (user?.app_metadata as { provider?: string } | undefined)?.provider;
  const signsInWithPhone = provider === 'phone' || (!user?.email && !!user?.phone);
  const signInValue = signsInWithPhone
    ? (user?.phone ? displayLaoPhone(user.phone) : '')
    : (user?.email || '');
  const contactIsPhone = !signsInWithPhone;
  // Pre-fill with the saved contact detail, or else a verified one already on the account.
  const contactSource = contactIsPhone ? (user?.contactPhone || user?.phone) : (user?.contactEmail || user?.email);
  const storedContact = contactSource ? (contactIsPhone ? displayLaoPhone(contactSource) : contactSource) : '';
  const contactChangedAt = contactIsPhone ? user?.contactPhoneChangedAt : user?.contactEmailChangedAt;
  const contactNextChange = contactChangedAt ? new Date(new Date(contactChangedAt).getTime() + CONTACT_CHANGE_MS) : null;
  const contactLocked = !!contactNextChange && contactNextChange.getTime() > Date.now();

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
      contact: storedContact,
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
        formData.dateOfBirth !== initial.dateOfBirth ||
        formData.contact.trim() !== initial.contact.trim()));

  const contactChanged = !!initial && formData.contact.trim() !== initial.contact.trim();
  const normalizedContact = contactIsPhone
    ? (formData.contact.trim() ? normalizeLaoPhone(formData.contact) : '')
    : formData.contact.trim().toLowerCase();
  const contactError =
    contactChanged && normalizedContact
      ? contactIsPhone
        ? (isValidLaoMobilePhone(normalizedContact) ? null : t.invalidPhone)
        : (EMAIL_RE.test(normalizedContact) ? null : t.invalidEmail)
      : null;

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
    if (!isDirty || contactError) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload = {
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        gender: formData.gender,
        dateOfBirth: formData.dateOfBirth,
        dob: formData.dateOfBirth,
        ...(contactChanged && !contactLocked
          ? contactIsPhone ? { contactPhone: normalizedContact } : { contactEmail: normalizedContact }
          : {}),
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
  const contactLine = signInValue;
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

          {/* Sign-in details: the identity the user signs in with, pre-filled and locked */}
          <section className="bg-white border border-gray-100 rounded-3xl p-5 sm:p-6 shadow-sm">
            <h2 className="text-base font-bold text-adv-slate">{t.signInDetails}</h2>
            <div className="mt-4">
              <label htmlFor="signInId" className="flex items-center gap-2 text-sm font-semibold text-adv-slate mb-1.5">
                {signsInWithPhone ? t.phone : t.email}
                <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  {t.usedToSignIn}
                </span>
              </label>
              <div className="relative">
                {signsInWithPhone
                  ? <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
                  : <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />}
                <input
                  id="signInId"
                  type={signsInWithPhone ? 'tel' : 'email'}
                  value={signInValue}
                  placeholder={t.noSignInId}
                  readOnly
                  aria-readonly="true"
                  aria-describedby="signInIdHint"
                  className="w-full h-12 pl-10 pr-10 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold text-gray-600 cursor-not-allowed focus:outline-none"
                />
                <Lock className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
              </div>
              <p id="signInIdHint" className="mt-2 text-xs text-gray-500 leading-relaxed">
                {signsInWithPhone ? t.phoneLockedHint : t.emailLockedHint}
              </p>
            </div>

            <div className="mt-5 pt-5 border-t border-gray-100">
              <label htmlFor="contactField" className={labelClass}>
                {contactIsPhone ? t.phone : t.email}
              </label>
              <div className="relative">
                {contactIsPhone
                  ? <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
                  : <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />}
                <input
                  id="contactField"
                  type={contactIsPhone ? 'tel' : 'email'}
                  inputMode={contactIsPhone ? 'tel' : 'email'}
                  autoComplete={contactIsPhone ? 'tel' : 'email'}
                  maxLength={contactIsPhone ? 20 : 200}
                  value={formData.contact}
                  onChange={(e) => setFormData((prev) => ({ ...prev, contact: e.target.value }))}
                  placeholder={contactIsPhone ? t.phonePlaceholder : t.emailPlaceholder}
                  disabled={contactLocked}
                  aria-invalid={!!contactError}
                  aria-describedby="contactFieldHint"
                  className={`${inputClass} h-12 pl-10 ${contactLocked ? 'pr-10 bg-gray-50 text-gray-600 cursor-not-allowed' : ''} ${contactError ? 'border-red-300 focus:border-red-400 focus:ring-red-100' : ''}`}
                />
                {contactLocked && <Lock className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />}
              </div>
              <p
                id="contactFieldHint"
                className={`mt-2 text-xs leading-relaxed ${contactError ? 'text-red-600' : contactChanged ? 'text-amber-700' : 'text-gray-500'}`}
              >
                {contactError
                  ?? (contactLocked && contactNextChange
                    ? t.contactLockedUntil.replace('{date}', formatDay(contactNextChange))
                    : contactChanged ? t.contactEditWarning : t.contactHint)}
              </p>
            </div>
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
                disabled={!isDirty || !!contactError || isSaving || isPreparingPhoto || showSuccess}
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
