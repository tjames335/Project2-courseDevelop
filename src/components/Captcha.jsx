import { useEffect, useRef } from 'react';

const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY;
export const captchaEnabled = Boolean(sitekey);

export function Captcha({ onToken }) {
  const container = useRef(null);
  useEffect(() => {
    if (!sitekey) return;
    let widget;
    const element = container.current;
    function mount() {
      widget = window.turnstile.render(element, {
        sitekey, callback: onToken, 'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''), size: 'flexible'
      });
    }
    function failed() { element.textContent = 'Verification unavailable. Reload to try again.'; }
    let script = document.getElementById('classroom-turnstile');
    if (!script) {
      script = document.createElement('script');
      script.id = 'classroom-turnstile';
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      document.head.appendChild(script);
    }
    if (window.turnstile) mount();
    else script.addEventListener('load', mount);
    script.addEventListener('error', failed);
    return () => {
      script.removeEventListener('load', mount);
      script.removeEventListener('error', failed);
      if (widget !== undefined) window.turnstile.remove(widget);
    };
  }, [onToken]);
  return sitekey ? <div ref={container} /> : null;
}
