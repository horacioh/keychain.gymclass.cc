type Turnstile = {
  render(container: HTMLElement, options: {
    sitekey: string;
    language: string;
    action: string;
    size: 'normal' | 'compact';
    'response-field': boolean;
    callback: (token: string) => void;
    'expired-callback': () => void;
    'error-callback': () => void;
  }): string;
  reset(id: string): void;
};

let loading: Promise<Turnstile> | undefined;

function loadTurnstile() {
  if (loading) return loading;
  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => {
      const api = (window as Window & { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api);
      else reject(new Error('Challenge unavailable'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Challenge unavailable'));
    };
    document.head.append(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export async function renderReservationChallenge(container: HTMLElement, sitekey: string, language: string, onToken: (token: string) => void, onError: () => void) {
  const api = await loadTurnstile();
  const id = api.render(container, {
    sitekey, language, action: 'reservation', size: container.clientWidth < 300 ? 'compact' : 'normal',
    'response-field': false, callback: onToken,
    'expired-callback': () => onToken(''), 'error-callback': onError,
  });
  return () => api.reset(id);
}
