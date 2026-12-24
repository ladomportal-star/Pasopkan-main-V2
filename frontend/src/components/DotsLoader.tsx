/** The same four dots as in index.html, which shows them before the app has downloaded. */
export default function DotsLoader({ className = "", text }: { className?: string; text?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-4 ${className}`}>
      <div className="psk-dots">
        <i /><i /><i /><i />
      </div>
      {text && <p className="text-adv-orange font-medium animate-pulse">{text}</p>}
    </div>
  );
}
