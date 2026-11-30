import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import SEO from '../components/SEO';

/**
 * Unknown URLs used to redirect to the home page, which search engines read as
 * duplicate home pages. A single-page app cannot send a 404 status, so this page
 * is marked noindex instead (Google treats it as a soft 404).
 */
export default function NotFound() {
  const { lang } = useLanguage();
  const lo = lang === 'lo';
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <SEO
        title={lo ? 'ບໍ່ພົບໜ້ານີ້' : 'Page not found'}
        description={lo ? 'ບໍ່ພົບໜ້າທີ່ທ່ານຊອກຫາ.' : 'The page you are looking for does not exist.'}
        noindex
      />
      <p className="text-sm font-black uppercase tracking-widest text-adv-orange">404</p>
      <h1 className="mt-3 text-3xl font-display font-bold text-adv-slate">
        {lo ? 'ບໍ່ພົບໜ້ານີ້' : 'Page not found'}
      </h1>
      <p className="mt-3 max-w-md text-slate-500">
        {lo
          ? 'ລິ້ງນີ້ອາດຈະຖືກລຶບ ຫຼື ພິມຜິດ. ລອງຄົ້ນຫາກິດຈະກຳຈາກໜ້າຫຼັກ.'
          : 'This link may have been removed or mistyped. Find events from the home page.'}
      </p>
      <Link
        to="/"
        className="mt-8 rounded-xl bg-adv-orange px-6 py-3 text-sm font-bold text-white hover:bg-orange-600"
      >
        {lo ? 'ກັບໄປໜ້າຫຼັກ' : 'Back to home'}
      </Link>
    </main>
  );
}
