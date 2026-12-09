// The sandboxed document has no access to the editor's URL or DOM.
(() => {
  const eventNames = new Set([
    'page_view', 'signup_completed', 'survey_submitted', 'coupon_claimed',
    'first_canvas_created', 'first_meeting_started', 'first_diagram_generated',
    'login', 'create_canvas', 'ai_generate', 'purchase', 'export_canvas', 'create_share_link',
  ]);
  const pages = new Set([
    '/', '/home', '/auth/login', '/auth/register', '/auth/callback', '/terms', '/privacy',
    '/settings', '/billing', '/help', '/canvas', '/share', '/embed', '/invite', '/other',
  ]);
  const categories = {
    login: ['method', 'email', 'google', 'github'],
    create_canvas: ['source', 'blank', 'template', 'sample'],
    ai_generate: ['diagram_type', 'auto', 'flowchart', 'mindmap', 'decision-tree', 'sequence', 'orgchart', 'er', 'timeline', 'other'],
    export_canvas: ['format', 'png', 'svg', 'pdf', 'json'],
    create_share_link: ['role', 'viewer', 'commenter', 'editor'],
  };
  let measurementId;

  function initialize(data) {
    if (measurementId || typeof data.measurementId !== 'string' ||
        !/^[Gg]-[A-Za-z0-9]{4,20}$/.test(data.measurementId) ||
        typeof data.clientId !== 'string' || !/^\d{1,10}\.\d{1,10}$/.test(data.clientId)) return;
    measurementId = data.measurementId;
    window.dataLayer = [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    });
    window.gtag('js', new Date());
    window.gtag('config', measurementId, {
      client_id: data.clientId,
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: location.origin + '/',
      page_referrer: '',
      ignore_referrer: true,
    });
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
    document.head.appendChild(script);
  }

  function send(data) {
    if (!measurementId || !eventNames.has(data.name) || !pages.has(data.page)) return;
    const params = {
      send_to: measurementId,
      page_path: data.page,
      page_location: location.origin + data.page,
      page_referrer: '',
      ignore_referrer: true,
    };
    const category = categories[data.name];
    if (category) {
      const [key, ...values] = category;
      const value = data.params?.[key];
      if (values.includes(value)) params[key] = value;
    }
    if (data.name === 'purchase') {
      const { value, currency, transaction_type: type } = data.params ?? {};
      if (!Number.isFinite(value) || value < 0 || !['USD', 'KRW'].includes(currency) ||
          !['subscription', 'credits'].includes(type)) return;
      Object.assign(params, { value, currency, transaction_type: type });
    }
    window.gtag('event', data.name, params);
  }

  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== location.origin || !event.data) return;
    if (event.data.kind === 'canvas-analytics:init') initialize(event.data);
    else if (event.data.kind === 'canvas-analytics:event') send(event.data);
  });
})();
