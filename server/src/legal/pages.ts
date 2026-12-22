import { privacyPolicy, type Block, type Lang, type LegalDetails } from './privacyText';

/** Строгая CSP: только собственные стили и скрипт страницы, запросы — только на этот же сервер. */
export const PAGE_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** `**жирный**` → <strong>, ссылки на этот сайт и почту становятся кликабельными. */
function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(https?:\/\/[^\s<,;)]+[^\s<,;).])/g, '<a href="$1">$1</a>')
    .replace(/([\w.+-]+@[\w-]+\.[\w.-]+\w)/g, '<a href="mailto:$1">$1</a>');
}

function block(b: Block): string {
  if (typeof b === 'string') return `<p>${inline(b)}</p>`;
  return `<ul>${b.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;
}

const STYLE = `
  :root { color-scheme: dark light; --bg:#120D0B; --card:#231917; --text:#FBF6EE; --muted:rgba(251,246,238,.66);
    --brass:#D98A2B; --burgundy:#5C1A1B; --border:rgba(217,138,43,.25); }
  @media (prefers-color-scheme: light) { :root { --bg:#FBF6EE; --card:#FFFFFF; --text:#231917;
    --muted:rgba(35,25,23,.7); --brass:#B86E14; --border:rgba(92,26,27,.16); } }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:16px/1.6 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 32px 20px 64px; }
  header { border-bottom: 1px solid var(--border); padding-bottom: 20px; margin-bottom: 8px; }
  h1 { font: 700 clamp(22px, 6.4vw, 34px)/1.15 "Oswald", "Arial Narrow", Arial, sans-serif; text-transform: uppercase; letter-spacing:.3px; margin: 0 0 8px; overflow-wrap: anywhere; hyphens: auto; }
  h2 { font-size: 19px; margin: 32px 0 8px; }
  .sub { color: var(--muted); margin: 0; }
  .meta { display:flex; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-top:14px; color:var(--brass); font-size:14px; font-weight:600; }
  a { color: var(--brass); }
  p, li { color: var(--text); }
  ul { padding-left: 22px; }
  li { margin: 6px 0; }
  strong { font-weight: 700; }
  .card { background: var(--card); border:1px solid var(--border); border-radius:16px; padding:20px; margin-top:20px; }
  .warn { background: var(--burgundy); color:#FBF6EE; border-radius:14px; padding:14px 16px; }
  .warn * { color:#FBF6EE; }
  label { display:block; font-size:14px; color:var(--muted); margin:14px 0 6px; }
  input[type=tel], input[type=password] { width:100%; padding:14px; border-radius:12px; border:1px solid var(--border);
    background: var(--bg); color: var(--text); font: 600 17px/1.2 ui-monospace, Menlo, monospace; }
  .check { display:flex; gap:10px; align-items:flex-start; margin-top:16px; color:var(--text); font-size:15px; }
  .check input { width:20px; height:20px; margin-top:3px; accent-color: var(--brass); }
  button { width:100%; margin-top:18px; padding:16px; border:0; border-radius:14px; background:var(--brass); color:#231917;
    font: 700 17px/1 Arial, sans-serif; text-transform: uppercase; cursor:pointer; }
  button:disabled { opacity:.45; cursor:default; }
  #result { margin-top:16px; font-weight:600; }
  footer { margin-top:40px; color:var(--muted); font-size:14px; }
`;

interface PageOptions {
  style?: string;
  /** Можно ли показывать страницу в поисковиках. */
  index?: boolean;
}

export function page(lang: Lang, title: string, body: string, script = '', { style = '', index = true }: PageOptions = {}): string {
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="${index ? 'index,follow' : 'noindex,nofollow'}">
<title>${escapeHtml(title)}</title>
<style>${STYLE}${style}</style>
</head>
<body><main>${body}</main>${script === '' ? '' : `<script>${script}</script>`}</body>
</html>`;
}

export function privacyPage(lang: Lang, details: LegalDetails, base: string): string {
  const doc = privacyPolicy(lang, details, base);
  const other = lang === 'kk' ? 'ru' : 'kk';
  const sections = doc.sections
    .map((s) => `<section><h2>${escapeHtml(s.title)}</h2>${s.blocks.map(block).join('')}</section>`)
    .join('');
  const body = `
    <header>
      <h1>${escapeHtml(doc.title)}</h1>
      <p class="sub">${escapeHtml(doc.subtitle)}</p>
      <div class="meta"><span>${escapeHtml(doc.edition)}</span><a href="/privacy?lang=${other}">${escapeHtml(doc.langSwitch)}</a></div>
    </header>
    ${sections}
    <footer>© Перевёрнутый дом · Төңкерілген үй · Актау</footer>`;
  return page(lang, `${doc.title} — Перевёрнутый дом`, body);
}

const DELETE_TEXT = {
  ru: {
    title: 'Удаление аккаунта',
    sub: 'Мобильное приложение «Перевёрнутый дом»',
    warn: 'Удаление необратимо. Имя, телефон, аватар и пароль будут стёрты, вход завершится на всех устройствах, фото льготных документов удалятся, а неиспользованные билеты будут аннулированы. Заказы останутся только в обезличенном виде для бухгалтерского учёта.',
    phone: 'Номер телефона',
    password: 'Пароль',
    confirm: 'Я понимаю, что аккаунт и неиспользованные билеты нельзя будет восстановить',
    button: 'Удалить аккаунт',
    busy: 'Удаляем…',
    done: 'Аккаунт удалён. Спасибо, что были с нами!',
    badPhone: 'Введите номер в формате +7 700 000-00-00',
    network: 'Нет связи с сервером. Попробуйте ещё раз.',
    help: 'Не помните пароль? Напишите нам или позвоните: +7 700 580-81-91, Instagram @wow_dom_aktau — удалим аккаунт по запросу.',
    policy: 'Политика конфиденциальности',
    switch: 'Қазақша',
  },
  kk: {
    title: 'Аккаунтты жою',
    sub: '«Төңкерілген үй» мобильді қосымшасы',
    warn: 'Жою қайтарылмайды. Аты, телефоны, аватары мен құпиясөзі өшіріледі, барлық құрылғыдағы кіру аяқталады, жеңілдік құжаттарының фотолары жойылады, ал пайдаланылмаған билеттердің күші жойылады. Тапсырыстар бухгалтерлік есеп үшін тек иесіздендірілген түрде қалады.',
    phone: 'Телефон нөмірі',
    password: 'Құпиясөз',
    confirm: 'Аккаунт пен пайдаланылмаған билеттерді қалпына келтіру мүмкін болмайтынын түсінемін',
    button: 'Аккаунтты жою',
    busy: 'Жойылуда…',
    done: 'Аккаунт жойылды. Бізбен бірге болғаныңызға рахмет!',
    badPhone: 'Нөмірді +7 700 000-00-00 форматында енгізіңіз',
    network: 'Сервермен байланыс жоқ. Қайталап көріңіз.',
    help: 'Құпиясөзді ұмыттыңыз ба? Бізге жазыңыз немесе қоңырау шалыңыз: +7 700 580-81-91, Instagram @wow_dom_aktau — сұраныс бойынша аккаунтты жоямыз.',
    policy: 'Құпиялылық саясаты',
    switch: 'Русский',
  },
} as const;

export function deleteAccountPage(lang: Lang): string {
  const t = DELETE_TEXT[lang];
  const other = lang === 'kk' ? 'ru' : 'kk';
  const body = `
    <header>
      <h1>${escapeHtml(t.title)}</h1>
      <p class="sub">${escapeHtml(t.sub)}</p>
      <div class="meta"><a href="/privacy?lang=${lang}">${escapeHtml(t.policy)}</a><a href="/account/delete?lang=${other}">${escapeHtml(t.switch)}</a></div>
    </header>
    <div class="card">
      <div class="warn">${escapeHtml(t.warn)}</div>
      <form id="f" novalidate>
        <label for="phone">${escapeHtml(t.phone)}</label>
        <input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+7 700 000-00-00" required>
        <label for="password">${escapeHtml(t.password)}</label>
        <input id="password" type="password" autocomplete="current-password" required>
        <label class="check"><input id="confirm" type="checkbox"> <span>${escapeHtml(t.confirm)}</span></label>
        <button id="go" type="submit" disabled>${escapeHtml(t.button)}</button>
        <div id="result" role="status" aria-live="polite"></div>
      </form>
    </div>
    <p class="sub" style="margin-top:20px">${escapeHtml(t.help)}</p>`;
  const script = `
    const T = ${JSON.stringify({ busy: t.busy, done: t.done, badPhone: t.badPhone, network: t.network, button: t.button, lang })};
    const f = document.getElementById('f'), go = document.getElementById('go'), out = document.getElementById('result');
    const phone = document.getElementById('phone'), pass = document.getElementById('password'), ok = document.getElementById('confirm');
    const ready = () => { go.disabled = !(ok.checked && phone.value.trim() && pass.value); };
    [phone, pass, ok].forEach((el) => el.addEventListener('input', ready));
    ok.addEventListener('change', ready);
    function normalize(v) {
      let d = v.replace(/\\D/g, '');
      if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
      if (d.length === 10) d = '7' + d;
      return d.length === 11 && d[0] === '7' ? '+' + d : null;
    }
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const number = normalize(phone.value);
      if (!number) { out.textContent = T.badPhone; return; }
      go.disabled = true; go.textContent = T.busy; out.textContent = '';
      try {
        const res = await fetch('/api/v1/account/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: number, password: pass.value }),
        });
        if (res.status === 204) { f.innerHTML = '<p><strong>' + T.done + '</strong></p>'; return; }
        const data = await res.json().catch(() => null);
        out.textContent = (data && data.error && data.error.message && data.error.message[T.lang]) || T.network;
      } catch { out.textContent = T.network; }
      go.textContent = T.button; ready();
    });`;
  return page(lang, `${t.title} — Перевёрнутый дом`, body, script);
}
