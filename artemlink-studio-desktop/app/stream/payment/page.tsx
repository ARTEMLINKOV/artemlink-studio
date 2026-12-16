import Link from 'next/link';
export const dynamic='force-dynamic';
const methods=[
 {id:'belarus',name:'Белорусская карта',currency:'BYN',description:'Перевод на карту белорусского банка',mark:'BY',className:'belarus'},
 {id:'russia',name:'Российская карта',currency:'RUB',description:'Перевод на карту российского банка',mark:'₽',className:'russia'},
 {id:'donationalerts',name:'DonationAlerts',currency:'По правилам сервиса',description:'Для остальных стран и регионов',mark:'DA',className:'donationalerts'}
];
export default function StreamPaymentPage(){return <main className="stream-payment-page"><Link href="/stream" className="stream-payment-back">← Вернуться к прослушке</Link><header><span className="eyebrow">ARTEMLINK / PRIORITY LISTENING</span><h1>Попасть вне очереди.</h1><p>Приоритетное прослушивание трека в эфире.</p><div className="stream-payment-price">300 ₽</div></header><section className="stream-payment-options">{methods.map(m=><article className="stream-payment-method" key={m.id}><div className={'stream-payment-mark '+m.className}>{m.mark}</div><div className="stream-payment-info"><h2>{m.name}</h2><p>{m.description}</p><small>{m.currency}</small></div><span className="stream-payment-status">Скоро</span></article>)}</section><p className="stream-payment-note">Платёжные реквизиты и автоматическое подтверждение подключаются отдельно для каждого способа. Пока оплата не настроена, деньги не переводите — заявка не будет помечена оплаченной.</p><footer>После подтверждения платежа трек автоматически получит приоритет в очереди.</footer></main>}
