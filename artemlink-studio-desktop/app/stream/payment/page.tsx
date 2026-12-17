'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import LocalizedCopy from '../../LocalizedCopy';
import {LOCALE_LABELS,translations,type Locale} from '../../../lib/i18n';
const methods=[
 {id:'belarus',name:'Белорусская карта',currency:'BYN',description:'Перевод на карту белорусского банка',mark:'BY',className:'belarus'},
 {id:'russia',name:'Российская карта',currency:'RUB',description:'Перевод на карту российского банка',mark:'₽',className:'russia'},
 {id:'donationalerts',name:'DonationAlerts',currency:'По правилам сервиса',description:'Для остальных стран и регионов',mark:'DA',className:'donationalerts'}
];
export default function StreamPaymentPage(){
 const [locale,setLocale]=useState<Locale>('ru');
 const [theme,setTheme]=useState<'dark'|'light'>('dark');
 useEffect(()=>{
  const savedLocale=localStorage.getItem('artemlink-locale');
  const browser=(navigator.language||'ru').slice(0,2);
  const detected=savedLocale==='en'||savedLocale==='kk'||savedLocale==='uk'?savedLocale:browser==='en'||browser==='kk'||browser==='uk'?browser:'ru';
  setLocale(detected);
  const savedTheme=localStorage.getItem('artemlink-theme')==='light'?'light':'dark';
  setTheme(savedTheme);document.documentElement.dataset.theme=savedTheme;
 },[]);
 useEffect(()=>{
  document.documentElement.lang=locale;
  localStorage.setItem('artemlink-locale',locale);
 },[locale]);
 const toggleTheme=()=>{
  const next=theme==='dark'?'light':'dark';
  setTheme(next);document.documentElement.dataset.theme=next;localStorage.setItem('artemlink-theme',next);
 };
 return <LocalizedCopy locale={locale}><main className="stream-payment-page">
  <nav className="stream-payment-controls" aria-label="Настройки отображения">
   <label htmlFor="stream-payment-language">{translations[locale].language}</label>
   <select id="stream-payment-language" value={locale} onChange={event=>setLocale(event.target.value as Locale)}>
    {(Object.keys(LOCALE_LABELS) as Locale[]).map(code=><option value={code} key={code}>{LOCALE_LABELS[code]}</option>)}
   </select>
   <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={theme==='dark'?translations[locale].themeLight:translations[locale].themeDark} title={theme==='dark'?translations[locale].themeLight:translations[locale].themeDark} aria-pressed={theme==='dark'}>
    {theme==='dark'?<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z"/></svg>}
   </button>
  </nav>
  <Link href="/stream" className="stream-payment-back">← Вернуться к прослушке</Link>
  <header><span className="eyebrow">ARTEMLINK / PRIORITY LISTENING</span><h1>Попасть вне очереди.</h1><p>Приоритетное прослушивание трека в эфире.</p><div className="stream-payment-price">300 ₽</div></header>
  <section className="stream-payment-options">{methods.map(m=><article className="stream-payment-method" key={m.id}><div className={'stream-payment-mark '+m.className}>{m.mark}</div><div className="stream-payment-info"><h2>{m.name}</h2><p>{m.description}</p><small>{m.currency}</small></div><span className="stream-payment-status">Скоро</span></article>)}</section>
  <p className="stream-payment-note">Платёжные реквизиты и автоматическое подтверждение подключаются отдельно для каждого способа. Пока оплата не настроена, деньги не переводите — заявка не будет помечена оплаченной.</p>
  <footer>После подтверждения платежа трек автоматически получит приоритет в очереди.</footer>
 </main></LocalizedCopy>;
}
