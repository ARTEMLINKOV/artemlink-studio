 "use client";

import { useEffect, useMemo, useState } from "react";

type Country = "Беларусь" | "Россия" | "Украина" | "Казахстан" | "Другая страна";
type Sample = { id: number; title: string; artist: string; genre: string; before?: string; after?: string };

const initialSamples: Sample[] = [
  { id: 1, title: "Пример сведения 01", artist: "ARTEMLINK", genre: "Hip-hop / Rap" },
  { id: 2, title: "Пример сведения 02", artist: "ARTEMLINK", genre: "Pop / R&B" },
  { id: 3, title: "Пример сведения 03", artist: "ARTEMLINK", genre: "Alternative" }
];

export default function Home() {
  const [country, setCountry] = useState<Country>("Беларусь");
  const [countryOpen, setCountryOpen] = useState(false);
  const [section, setSection] = useState<"home" | "client" | "owner">("home");
  const [samples, setSamples] = useState(initialSamples);
  const [service, setService] = useState("Сведение + мастеринг");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [track, setTrack] = useState("");
  const [brief, setBrief] = useState("");
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState("");
  const [contractOpen, setContractOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [ownerPreview, setOwnerPreview] = useState(false);
  const [ownerAuthenticated, setOwnerAuthenticated] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerError, setOwnerError] = useState("");
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [uploadDestination, setUploadDestination] = useState("");
  const [destinationMessage, setDestinationMessage] = useState("");
  const [versionLabels, setVersionLabels] = useState<Record<string,string>>({});
  const [versionFiles, setVersionFiles] = useState<Record<string,File | null>>({});
  const [versionBusy, setVersionBusy] = useState<string>("");
  const [orders, setOrders] = useState<Array<{id:string;name:string;email:string;country:string;service:string;track:string;brief:string;status:string;createdAt:string;files?:Array<{id:string;originalName:string;size:number;mimeType:string}>;versions?:Array<{id:string;label:string;originalName:string;size:number;mimeType:string;createdAt:string}>}>>([]);

  useEffect(() => {
    setIsDesktopApp(typeof window !== "undefined" && "artemlinkDesktop" in window);
    fetch("/api/auth/me").then(r => r.json()).then(data => {
      setOwnerAuthenticated(Boolean(data.authenticated));
      setSetupRequired(Boolean(data.setupRequired));
    }).catch(() => {});
  }, []);

  async function ownerAuth() {
    setOwnerBusy(true); setOwnerError("");
    try {
      const response = await fetch(setupRequired ? "/api/auth/setup" : "/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: ownerPassword })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось выполнить вход.");
      if (setupRequired) {
        const login = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: ownerPassword }) });
        const loginData = await login.json();
        if (!login.ok) throw new Error(loginData.error || "Пароль создан, но войти не удалось.");
        setSetupRequired(false);
      }
      setOwnerAuthenticated(true); setOwnerPassword("");
      await loadOrders();
    } catch (error) { setOwnerError(error instanceof Error ? error.message : "Ошибка авторизации."); }
    finally { setOwnerBusy(false); }
  }

  async function loadOrders() {
    const response = await fetch("/api/orders");
    if (response.ok) { const data = await response.json(); setOrders(data.orders || []); }
  }

  async function loadUploadDestination() {
    const response = await fetch("/api/settings/upload-destination");
    if (response.ok) { const data = await response.json(); setUploadDestination(data.destination || ""); }
  }

  async function chooseUploadDestination() {
    if (!window.artemlinkDesktop) { setDestinationMessage("Выбор папки доступен в настольном приложении."); return; }
    const selected = await window.artemlinkDesktop.chooseUploadFolder();
    if (!selected) return;
    const response = await fetch("/api/settings/upload-destination", { method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({destination:selected}) });
    const data = await response.json();
    if (!response.ok) { setDestinationMessage(data.error || "Не удалось сохранить папку."); return; }
    setUploadDestination(data.destination);
    setDestinationMessage("Папка сохранена. Новые исходники и версии будут записываться туда.");
  }

  async function uploadVersion(orderId: string) {
    const file = versionFiles[orderId];
    const label = (versionLabels[orderId] || "").trim();
    if (!file || !label) { setOwnerError("Для версии укажи название и выбери аудиофайл."); return; }
    setVersionBusy(orderId); setOwnerError("");
    try {
      const form = new FormData(); form.append("label",label); form.append("file",file,file.name);
      const response = await fetch(`/api/orders/${orderId}/versions`,{method:"POST",body:form});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось загрузить версию.");
      setVersionLabels(current=>({...current,[orderId]:""}));
      setVersionFiles(current=>({...current,[orderId]:null}));
      await loadOrders();
    } catch (error) { setOwnerError(error instanceof Error ? error.message : "Ошибка загрузки версии."); }
    finally { setVersionBusy(""); }
  }

  async function changeOrderStatus(id: string, status: string) {
    const response = await fetch(`/api/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    if (response.ok) await loadOrders();
    else setOwnerError("Не удалось изменить статус заказа.");
  }

  async function ownerLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setOwnerAuthenticated(false); setOrders([]); setSection("home");
  }

  useEffect(() => { if (section === "owner" && ownerAuthenticated) { loadOrders(); loadUploadDestination(); } }, [section, ownerAuthenticated]);

  const currency = useMemo(() => country === "Беларусь" ? "BYN" : country === "Россия" ? "RUB" : country === "Украина" ? "UAH" : country === "Казахстан" ? "KZT" : "валюта по согласованию", [country]);

  async function createOrder() {
    if (!name.trim() || !email.trim() || !track.trim()) {
      setNotice("Заполни имя, контактный e-mail и название проекта.");
      return;
    }
    setNotice("Создаём заказ и загружаем файлы…");
    try {
      const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, email, country, service, track, brief }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось создать заказ.");
      if (uploadFiles.length) {
        const form = new FormData();
        form.append("uploadToken", data.order.uploadToken);
        uploadFiles.forEach(file => form.append("files", file, file.name));
        const uploadResponse = await fetch(`/api/orders/${data.order.id}/files`, { method: "POST", body: form });
        const uploadData = await uploadResponse.json();
        if (!uploadResponse.ok) throw new Error(`Заказ создан, но файлы не загружены: ${uploadData.error || "ошибка загрузки"}. Номер заказа: ${data.order.id.slice(0,8).toUpperCase()}`);
      }
      setNotice(`Заказ создан. Номер: ${data.order.id.slice(0, 8).toUpperCase()}. ${uploadFiles.length ? `Загружено файлов: ${uploadFiles.length}.` : ""}`);
      setContractOpen(true);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка отправки заказа."); }
  }

  function addSample() {
    const next = samples.length + 1;
    setSamples([...samples, { id: Date.now(), title: `Новый пример ${String(next).padStart(2, "0")}`, artist: "Укажи исполнителя", genre: "Жанр не указан" }]);
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#" onClick={() => setSection("home")}><span className="brand-mark">A.</span><span>ARTEMLINK <i>STUDIO</i></span></a>
        <nav>
          <a href="#services">Услуги</a><a href="#portfolio">Портфолио</a><a href="#process">Как работаем</a>
        </nav>
        <div className="top-actions">
          <button className="country-btn" onClick={() => setCountryOpen(!countryOpen)}>{country}⌄</button>
          {isDesktopApp && <button className="outline-btn" onClick={() => { setOwnerPreview(false); setSection(section === "owner" ? "home" : "owner"); }}>{section === "owner" ? "Публичный сайт" : "Управление"}</button>}
          <button className="outline-btn" onClick={() => setSection("client")}>Личный кабинет</button>
        </div>
      </header>

      {countryOpen && <div className="country-menu">
        {(["Беларусь", "Россия", "Украина", "Казахстан", "Другая страна"] as Country[]).map(c => <button key={c} onClick={() => {setCountry(c); setCountryOpen(false);}}>{c}{c === "Другая страна" ? " ↗" : ""}</button>)}
        <small>Страна нужна для выбора валюты и подходящих условий договора.</small>
      </div>}

      {section === "home" && <>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="dot"/> НЕЗАВИСИМАЯ АУДИОПРОДАКШН-ПЛАТФОРМА</div>
            <h1>ТВОЙ ТРЕК.<br/><span>ТВОЁ ЗВУЧАНИЕ.</span></h1>
            <p className="lead">Сведение, мастеринг и музыкальная дистрибуция. От первых исходников до готового релиза — в одном пространстве.</p>
            <div className="hero-buttons"><button className="primary-btn" onClick={() => setSection("client")}>Оформить заказ <b>↗</b></button><a className="text-link" href="#portfolio">Послушать работы <span>↓</span></a></div>
            <div className="hero-meta"><span>01 / СВЕДЕНИЕ</span><span>02 / МАСТЕРИНГ</span><span>03 / ДИСТРИБУЦИЯ</span></div>
          </div>
          <div className="hero-art">
            <div className="disc"><div className="disc-inner"><div className="disc-label">AL<br/><small>STUDIO</small></div></div></div>
            <div className="art-caption"><span>INDEPENDENT SOUND</span><span>EST. 2026</span></div>
          </div>
        </section>

        <section className="ticker"><span>СВЕДЕНИЕ</span><b>✳</b><span>МАСТЕРИНГ</span><b>✳</b><span>ДИСТРИБУЦИЯ</span><b>✳</b><span>ТВОЯ МУЗЫКА</span></section>

        <section className="section" id="services">
          <div className="section-head"><div><div className="eyebrow">ЧТО МЫ ДЕЛАЕМ</div><h2>ЗВУК, КОТОРЫЙ<br/>РАБОТАЕТ НА ТЕБЯ.</h2></div><p>Понятный процесс, прозрачные условия и контроль каждого этапа прямо в личном кабинете.</p></div>
          <div className="service-grid">
            <article className="service-card"><span className="number">01</span><div className="service-icon">≋</div><h3>Сведение</h3><p>Баланс, пространство, обработка вокала и инструментов. Собираем все элементы в цельное звучание.</p><a onClick={() => {setService("Сведение"); setSection("client");}}>Заказать услугу ↗</a></article>
            <article className="service-card"><span className="number">02</span><div className="service-icon">◉</div><h3>Мастеринг</h3><p>Финальная обработка, контроль громкости и подготовка аудио под выбранные площадки.</p><a onClick={() => {setService("Мастеринг"); setSection("client");}}>Заказать услугу ↗</a></article>
            <article className="service-card"><span className="number">03</span><div className="service-icon">⇧</div><h3>Дистрибуция</h3><p>Подготовка релиза, метаданные, обложка и сопровождение отправки на музыкальные платформы.</p><a onClick={() => {setService("Дистрибуция"); setSection("client");}}>Заказать услугу ↗</a></article>
          </div>
        </section>

        <section className="portfolio section" id="portfolio">
          <div className="section-head"><div><div className="eyebrow">ЗВУЧАНИЕ В ДЕТАЛЯХ</div><h2>ДО / ПОСЛЕ.</h2></div><p>Фрагменты реальных проектов. Каждый пример можно будет прослушать в исходной и обработанной версиях.</p></div>
          <div className="sample-grid">{samples.map((s, i) => <article className="sample-card" key={s.id}><div className="sample-top"><span>0{i+1}</span><span>{s.genre}</span></div><div className="wave">{Array.from({length:46}, (_,n)=><i key={n} style={{height:`${12 + ((n*17+i*13)%55)}%`}}/>)}</div><h3>{s.title}</h3><p>{s.artist}</p><div className="audio-row"><button aria-label="Воспроизвести" className="play">▶</button><div className="audio-track"><i/></div><span>00:30</span></div><div className="compare"><span>ORIGINAL</span><span>MIXED</span></div></article>)}</div>
        </section>

        <section className="process section" id="process"><div className="eyebrow">ПРОСТОЙ ПРОЦЕСС</div><h2>ОТ ФАЙЛОВ ДО<br/>ГОТОВОГО РЕЛИЗА.</h2><div className="steps"><div><b>01</b><h3>Оформляешь заказ</h3><p>Выбираешь услугу, описываешь задачу и загружаешь материалы.</p></div><div><b>02</b><h3>Согласовываешь условия</h3><p>Изучаешь договор, подтверждаешь условия и получаешь свой экземпляр.</p></div><div><b>03</b><h3>Работаем над звуком</h3><p>Следишь за статусом и согласовываешь результат в кабинете.</p></div><div><b>04</b><h3>Получаешь результат</h3><p>Скачиваешь финальные файлы и сохраняешь историю проекта.</p></div></div></section>

        <section className="cta"><div><div className="eyebrow">ГОТОВ НАЧАТЬ?</div><h2>ДАВАЙ СДЕЛАЕМ<br/>ТВОЙ ЗВУК.</h2></div><button className="primary-btn" onClick={() => setSection("client")}>Создать заказ ↗</button></section>
      </>}

      {section === "client" && <section className="workspace">
        <button className="back" onClick={() => {setSection("home");setNotice("");}}>← На главную</button>
        <div className="eyebrow">ЛИЧНЫЙ КАБИНЕТ / НОВЫЙ ПРОЕКТ</div><h1 className="workspace-title">НОВЫЙ ЗАКАЗ.</h1>
        <div className="form-layout"><div className="form-main">
          <label>ТВОЁ ИМЯ<input value={name} onChange={e=>setName(e.target.value)} placeholder="Как к тебе обращаться"/></label>
          <label>EMAIL ДЛЯ СВЯЗИ<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>
          <label>СТРАНА<select value={country} onChange={e=>setCountry(e.target.value as Country)}>{["Беларусь","Россия","Украина","Казахстан","Другая страна"].map(c=><option key={c}>{c}</option>)}</select></label>
          <label>УСЛУГА<select value={service} onChange={e=>setService(e.target.value)}>{["Сведение","Сведение + мастеринг","Мастеринг","Дистрибуция","Комплексный релиз"].map(s=><option key={s}>{s}</option>)}</select></label>
          <label>НАЗВАНИЕ ПРОЕКТА / ТРЕКА<input value={track} onChange={e=>setTrack(e.target.value)} placeholder="Название трека или релиза"/></label>
          <label>ТЕХНИЧЕСКОЕ ЗАДАНИЕ<textarea value={brief} onChange={e=>setBrief(e.target.value)} placeholder="Желаемое звучание, референсы, пожелания..." rows={5}/></label>
          <label className="upload">ИСХОДНЫЕ ФАЙЛЫ<input type="file" multiple accept=".wav,.mp3,.aiff,.aif,.flac,.zip,.rar,.7z" onChange={e=>setUploadFiles(Array.from(e.target.files || []))} /><small>WAV, MP3, AIFF, FLAC или архивы. До 200 МБ на файл, до 500 МБ на заказ. Файлы хранятся в закрытой папке и доступны только владельцу.</small>{uploadFiles.length > 0 && <small className="selected-files">Выбрано файлов: {uploadFiles.length} · {(uploadFiles.reduce((n,f)=>n+f.size,0)/1024/1024).toFixed(1)} МБ</small>}</label>
          <button className="primary-btn" onClick={createOrder}>Продолжить к договору ↗</button>
          {notice && <p className="notice">{notice}</p>}
        </div><aside className="summary"><span className="eyebrow">ВАШ ЗАКАЗ</span><h3>{service}</h3><p>Страна: {country}</p><p>Валюта: {currency}</p><div className="rule"/><p className="muted">Стоимость и сроки будут согласованы до подписания договора. Никаких скрытых условий.</p><div className="rule"/><strong>Следующий шаг</strong><p className="muted">Проверка данных и ознакомление с договором между физическими лицами.</p></aside></div>
      </section>}

      {section === "owner" && <section className="workspace">
        <button className="back" onClick={()=>setSection("home")}>← На публичный сайт</button>
        <div className="eyebrow">АРТЕМЛИНК / ЗАЩИЩЁННОЕ УПРАВЛЕНИЕ</div>
        {!ownerAuthenticated ? <div className="admin-login">
          <h1 className="workspace-title">{setupRequired ? "СОЗДАНИЕ ВЛАДЕЛЬЦА." : "ВХОД В СИСТЕМУ."}</h1>
          <p className="muted">{setupRequired ? "Первый запуск. Придумай пароль не короче 12 символов. Первичная настройка разрешена только с этого компьютера." : "Доступ только для владельца ARTEMLINK STUDIO."}</p>
          <label className="admin-password">{setupRequired ? "ПРИДУМАЙТЕ ПАРОЛЬ" : "ПАРОЛЬ ВЛАДЕЛЬЦА"}<input type="password" autoComplete="current-password" value={ownerPassword} onChange={e=>setOwnerPassword(e.target.value)} placeholder="Не менее 12 символов" onKeyDown={e=>{if(e.key==="Enter") ownerAuth();}} /></label>
          <button className="primary-btn" disabled={ownerBusy || ownerPassword.length < (setupRequired ? 12 : 1)} onClick={ownerAuth}>{ownerBusy ? "Подождите…" : setupRequired ? "Создать учётную запись ↗" : "Войти ↗"}</button>
          {ownerError && <p className="notice">{ownerError}</p>}
        </div> : <>
          <div className="admin-heading"><h1 className="workspace-title">ПАНЕЛЬ ВЛАДЕЛЬЦА.</h1><div><button className="outline-btn" onClick={()=>{setOwnerPreview(true);setSection("home");}}>Посмотреть сайт как клиент ↗</button> <button className="outline-btn" onClick={ownerLogout}>Выйти</button></div></div>
          <div className="admin-card storage-settings"><span>ПАПКА ДЛЯ ИСХОДНИКОВ И ВЕРСИЙ</span><p className="storage-path">{uploadDestination || "Пока используется папка данных приложения по умолчанию."}</p><button className="outline-btn" onClick={chooseUploadDestination}>Выбрать папку на компьютере ↗</button><small>Клиенты не видят этот путь и не могут его менять. Настройка действует для новых загрузок.</small>{destinationMessage && <p className="notice">{destinationMessage}</p>}</div>
          <div className="admin-grid"><div className="admin-card"><span>ПОРТФОЛИО</span><strong>{samples.length}</strong><p>Примеров в текущем интерфейсе</p><button className="outline-btn" onClick={addSample}>+ Добавить пример</button></div><div className="admin-card"><span>ВСЕ ЗАКАЗЫ</span><strong>{orders.length}</strong><p>Сохранены на этом компьютере</p></div><div className="admin-card"><span>НОВЫЕ ЗАКАЗЫ</span><strong>{orders.filter(o=>o.status==="Новый").length}</strong><p>Требуют внимания</p><button className="outline-btn" onClick={loadOrders}>Обновить список</button></div></div>
          <div className="orders-panel"><div className="orders-title"><h2>ЗАКАЗЫ КЛИЕНТОВ</h2><button className="outline-btn" onClick={loadOrders}>↻ Обновить</button></div>
          {orders.length === 0 ? <p className="muted">Пока заказов нет. Когда клиент отправит форму на сайте, заказ появится здесь.</p> : orders.map(order=><article className="order-row" key={order.id}><div className="order-main"><b>{order.track}</b><span>{order.name} · {order.email}</span><small>{order.service} · {order.country} · {new Date(order.createdAt).toLocaleString("ru-RU")}</small>{order.brief && <p>{order.brief}</p>}{order.files && order.files.length > 0 && <div className="order-files"><b>ИСХОДНИКИ КЛИЕНТА</b>{order.files.map(file=><a key={file.id} href={`/api/files/${file.id}`}>{file.originalName} · {(file.size/1024/1024).toFixed(1)} МБ ↧</a>)}</div>}
            <div className="order-files version-files"><b>ГОТОВЫЕ ВЕРСИИ ПРОЕКТА</b>{(order.versions || []).map(version=><div className="version-item" key={version.id}><span>{version.label} · {version.originalName}</span><audio controls preload="none" src={`/api/files/${version.id}`}/><a href={`/api/files/${version.id}`}>Скачать ↧</a></div>)}
            <div className="version-upload"><input value={versionLabels[order.id] || ""} onChange={e=>setVersionLabels(current=>({...current,[order.id]:e.target.value}))} placeholder="Например: Mix v1 / Master Final"/><input type="file" accept=".wav,.mp3,.flac,.aiff,.aif" onChange={e=>setVersionFiles(current=>({...current,[order.id]:e.target.files?.[0] || null}))}/><button className="outline-btn" disabled={versionBusy===order.id} onClick={()=>uploadVersion(order.id)}>{versionBusy===order.id ? "Загружаю…" : "Загрузить версию"}</button></div></div></div><select aria-label="Статус заказа" value={order.status} onChange={e=>changeOrderStatus(order.id,e.target.value)}>{["Новый","В работе","Ожидает ответа","Завершён","Отменён"].map(status=><option key={status}>{status}</option>)}</select></article>)}
          </div>
          <p className="notice">Пароли хранятся в виде криптографического хеша, а доступ к заказам проверяется сервером. Исходники и версии хранятся вне публичной папки и скачиваются только после входа владельца. Антивирусная проверка, резервные копии и 2FA ещё не реализованы. Не подключай публичный туннель до их реализации.</p>
        </>}
      </section>}

      {contractOpen && <div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>setContractOpen(false)}>×</button><div className="eyebrow">ПРЕДВАРИТЕЛЬНЫЙ ПРОСМОТР</div><h2>УСЛОВИЯ ЗАКАЗА</h2><p>Это пока не готовый к подписанию юридический документ. После выбора применимого права подготовим отдельный договор между двумя физическими лицами.</p><div className="contract-preview"><b>Заказчик:</b> {name}<br/><b>Исполнитель:</b> Артём (ФИО и данные будут добавлены)<br/><b>Страна заказчика:</b> {country}<br/><b>Услуга:</b> {service}<br/><b>Проект:</b> {track}<br/><b>Описание:</b> {brief || "Не указано"}<br/><b>Цена и срок:</b> согласуются отдельно до заключения договора.</div><label className="check"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> Я понимаю, что это предварительный просмотр, а не подписание договора.</label><button className="primary-btn" disabled={!accepted} onClick={()=>{setContractOpen(false);setNotice("Данные сохранены только в демонстрации. Подписание будет включено после реализации юридического модуля.");}}>Подтвердить ознакомление</button></div></div>}

      {ownerPreview && isDesktopApp && <div className="preview-ribbon"><span>ПРЕДПРОСМОТР ПУБЛИЧНОГО САЙТА — КЛИЕНТСКИЙ ВИД</span><button onClick={()=>{setOwnerPreview(false);setSection("owner");}}>Вернуться в панель владельца ↗</button></div>}
      <footer><div className="brand"><span className="brand-mark">A.</span><span>ARTEMLINK <i>STUDIO</i></span></div><span>© 2026 ARTEMLINK STUDIO</span><span>Сведение · Мастеринг · Дистрибуция</span></footer>
    </main>
  );
}