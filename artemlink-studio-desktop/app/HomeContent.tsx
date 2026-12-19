 "use client";

import { useEffect, useMemo, useState, useRef, type PointerEvent, type ReactNode } from "react";
import { LOCALE_LABELS, translations, type Locale } from "../lib/i18n";
import LocalizedCopy from "./LocalizedCopy";

const TWITCH_CHANNEL = "artemlink0v";
const TWITCH_URL = `https://www.twitch.tv/${TWITCH_CHANNEL}`;
const STREAM_LINKS = [
  { label: "TikTok", href: "https://www.tiktok.com/@artemlinkk", className: "tiktok", mark: "♪" },
  { label: "Telegram · канал", href: "https://t.me/artemlink_music", className: "telegram", mark: "↗" },
  { label: "Telegram · чат", href: "https://t.me/artemlink_chat", className: "telegram", mark: "✦" }
];
const STREAM_RATING_LABELS = ["бот", "мимо кассы", "нормально", "явно шарит", "включил бы ещё раз"];

type Country = "Беларусь" | "Россия" | "Украина" | "Казахстан" | "Другая страна";
type Sample = { id: string; title: string; artist: string; genre: string; description?: string; hasOriginal?: boolean; hasMixed?: boolean; active?: number };
type ChatMessage = {id:string;senderRole:string;senderName:string;body:string;createdAt:string};
type StudioOrder = {id:string;name:string;email:string;country:string;service:string;track:string;brief:string;status:string;createdAt:string;paymentStatus?:string;price?:string;dueDate?:string;archivedAt?:string|null;giftApplied?:number|boolean;pointsUsed?:number;hostScore?:number|null;hostComment?:string|null;files?:Array<{id:string;originalName:string;size:number;mimeType:string;createdAt?:string}>;versions?:Array<{id:string;label:string;originalName:string;size:number;mimeType:string;createdAt:string}>};

function ArrowIcon({direction="up-right"}:{direction?:"up-right"|"down"|"left"}) {
  const paths = {
    "up-right": "M7 17 17 7M7 7h10v10",
    down: "M12 4v16m-7-7 7 7 7-7",
    left: "M19 12H5m7-7-7 7 7 7"
  };
  return <svg className="ui-arrow" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[direction]} /></svg>;
}

function UserIcon() { return <svg className="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c.8-4 3.3-6 7.5-6s6.7 2 7.5 6"/></svg>; }
function SupportIcon() { return <svg className="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v12H9l-5 3V5Z"/><path d="m5 7 7 6 7-6"/></svg>; }
function CloseIcon() { return <svg className="ui-icon close-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>; }
function ChevronDownIcon() { return <svg className="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>; }

type AppIconName = "home" | "orders" | "distribution" | "headphones" | "trophy" | "bell" | "support" | "shield" | "settings" | "palette" | "globe" | "logout" | "menu" | "close" | "music" | "crown" | "disc" | "mic" | "heart" | "chevron";
const ACCOUNT_NAV_GROUPS = [
  [{key:"myProfile",target:"profile",icon:"home"},{key:"myOrders",target:"orders",icon:"orders"},{key:"distributionNav",target:"distribution",icon:"distribution"},{key:"streamListening",target:"stream",icon:"headphones"},{key:"awards",target:"awards",icon:"trophy"}],
  [{key:"notifications",target:"notifications",icon:"bell"},{key:"support",target:"support",icon:"support"},{key:"privacyData",target:"privacy",icon:"shield"}],
  [{key:"settings",target:"settings",icon:"settings"},{key:"appearance",target:"appearance",icon:"palette"},{key:"language",target:"language",icon:"globe"}]
] as const satisfies ReadonlyArray<ReadonlyArray<{key:string;target:string;icon:AppIconName}>>;
function AppIcon({name}:{name:AppIconName}) {
  const paths:Record<AppIconName,ReactNode> = {
    home:<><path d="m3 10 9-7 9 7"/><path d="M5 9v11h5v-6h4v6h5V9"/></>,
    orders:<><path d="M7 4h10a2 2 0 0 1 2 2v15H5V6a2 2 0 0 1 2-2Z"/><path d="M9 3v4m6-4v4M8 11h8m-8 4h6"/></>,
    distribution:<><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 7 9 5 9-5M3 7v10l9 5 9-5V7m-9 5v10"/></>,
    headphones:<><path d="M4 13v-2a8 8 0 0 1 16 0v2"/><path d="M4 13h3v7H6a2 2 0 0 1-2-2v-5Zm16 0h-3v7h1a2 2 0 0 0 2-2v-5Z"/></>,
    trophy:<><path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 1v5m-4 2h8m-7-2h6"/></>,
    bell:<><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    support:<><path d="M4 5h16v12H9l-5 3V5Z"/><path d="M9 10h6m-6 4h4"/></>,
    shield:<><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    settings:<><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" transform="translate(-1 -2) scale(1.08)"/></>,
    palette:<><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.4-3.4 1.8 1.8 0 0 1 1.3-3.1H18a3 3 0 0 0 3-3c0-4.7-4-8.5-9-8.5Z"/><circle cx="7.5" cy="11" r=".8"/><circle cx="10" cy="7.5" r=".8"/><circle cx="15" cy="8" r=".8"/></>,
    globe:<><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18m0-18a14 14 0 0 0 0 18"/></>,
    logout:<><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></>,
    menu:<><path d="M4 6h16M4 12h16M4 18h16"/></>,
    close:<><path d="m6 6 12 12M18 6 6 18"/></>,
    music:<><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></>,
    crown:<><path d="m3 8 5 4 4-7 4 7 5-4-2 12H5L3 8Z"/><circle cx="3" cy="7" r="1"/><circle cx="12" cy="4" r="1"/><circle cx="21" cy="7" r="1"/></>,
    disc:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    mic:<><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-4 0h8"/></>,
    heart:<><path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11A4.8 4.8 0 0 1 12 6.1a4.8 4.8 0 0 1 8.8 2.7Z"/></>,
    chevron:<path d="m9 18 6-6-6-6"/>
  };
  return <svg className="app-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
function rewardIconName(icon:string):AppIconName {
  if(icon==="crown")return "crown";
  if(icon==="disc"||icon==="vinyl")return "disc";
  if(icon==="headphones")return "headphones";
  if(icon==="mic")return "mic";
  return "trophy";
}

function ServiceGlyph({kind}:{kind:"mix"|"master"|"release"}) {
  if(kind==="mix") return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M5 24h4l3-10 5 20 5-27 5 34 5-23 4 13 3-7h4"/></svg>;
  if(kind==="master") return <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17"/><circle cx="24" cy="24" r="10"/><circle cx="24" cy="24" r="3"/><path d="M24 7v7M41 24h-7M24 41v-7M7 24h7"/></svg>;
  return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 34V8m-9 9 9-9 9 9M10 39h28"/></svg>;
}

function RefreshIcon() {
  return <svg className="ui-arrow ui-refresh" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6.5L20 12M4 12l2 5.5A7 7 0 0 0 18.4 15"/></svg>;
}

function SocialGlyph({platform}:{platform:string}) {
  const p=platform.toLowerCase();
  if(p.includes("telegram")||p.includes("телеграм")) return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 17-7-4 17-5-5-3 3v-6l9-7-11 5-3-1Z"/></svg>;
  if(p.includes("instagram")||p.includes("инст")) return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" className="fill-dot"/></svg>;
  if(p.includes("youtube")||p.includes("ютуб")) return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="m10 9 5 3-5 3Z"/></svg>;
  if(p.includes("tiktok")||p.includes("тикток")) return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v11a4 4 0 1 1-4-4M14 3c1 3 3 5 6 5"/></svg>;
  if(p.includes("vk")||p.includes("вконтакте")) return <svg viewBox="0 0 24 24" aria-hidden="true"><text x="3" y="16" fontSize="11" fontWeight="800" stroke="none" fill="currentColor">VK</text></svg>;
  if(p.includes("spotify")) return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M6.5 9c4-1.3 7.9-.8 11 1M7.5 12c3.1-1 6.5-.5 9.2.9M8.5 15c2.4-.7 4.7-.3 6.7.7"/></svg>;
  if(p.includes("soundcloud")) return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14v4M6 11v7M9 9v9M12 7v11h7a3 3 0 0 0 0-6 5 5 0 0 0-7-5Z"/></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/></svg>;
}

function StreamBrief({brief}:{brief:string}) {
  let data: Record<string, unknown> = {};
  try { const parsed = JSON.parse(brief); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>; } catch { return <pre>{brief}</pre>; }
  const field = (key:string) => typeof data[key] === "string" ? String(data[key]).trim() : "";
  const rows = [["Исполнитель",field("artist")],["Жанр",field("genre")],["Профиль",field("profile")]] .filter((item) => item[1]);
  return <div className="stream-brief"><div className="stream-brief-grid">{rows.map(([label,value])=><div key={label}><span>{label}</span><b>{value}</b></div>)}</div>{field("comment") && <div className="stream-brief-comment"><span>ВОПРОС К ЗВУКОРЕЖИССЁРУ</span><p>{field("comment")}</p></div>}<div className="stream-brief-consent">Подтверждение прав и согласие на публичное воспроизведение получено</div></div>;
}

export default function HomeContent({initialSection='home'}:{initialSection?:'home'|'stream'}) {
  const [locale,setLocale]=useState<Locale>("ru");
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const [country, setCountry] = useState<Country>("Беларусь");
  const [countryOpen, setCountryOpen] = useState(false);
  const [section, setSection] = useState<"home" | "client" | "owner" | "distribution" | "stream">(initialSection);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [customer, setCustomer] = useState<{id:string;name:string;email:string;avatarUrl?:string|null;bio?:string;displayedRewards?:string}|null>(null);
  const [profileName,setProfileName]=useState('');
  const [profileBio,setProfileBio]=useState('');
  const [displayedRewards,setDisplayedRewards]=useState<string[]>([]);
  const [notificationOpen,setNotificationOpen]=useState(false);
  const [accountTab,setAccountTab]=useState<'profile'|'security'|'messages'>('profile');
  const [directConversations,setDirectConversations]=useState<any[]>([]);
  const [directSearch,setDirectSearch]=useState('');
  const [activeConversation,setActiveConversation]=useState('');
  const [directMessages,setDirectMessages]=useState<any[]>([]);
  const [directDraft,setDirectDraft]=useState('');
  const [publicProfile,setPublicProfile]=useState<any>(null);
  const [profileAvatar,setProfileAvatar]=useState<File|null>(null);
  const [profileCropUrl,setProfileCropUrl]=useState('');
  const [profileCropZoom,setProfileCropZoom]=useState(1);
  const [profileCropOffset,setProfileCropOffset]=useState({x:0,y:0});
  const cropCanvasRef=useRef<HTMLCanvasElement|null>(null);
  const cropDragRef=useRef<{x:number;y:number;offsetX:number;offsetY:number}|null>(null);
  const [profileBusy,setProfileBusy]=useState(false);
  const [customerCurrentPassword,setCustomerCurrentPassword]=useState('');
  const [customerNewPassword,setCustomerNewPassword]=useState('');
  const [customerConfirmPassword,setCustomerConfirmPassword]=useState('');
  const [customerSecurityMessage,setCustomerSecurityMessage]=useState('');
  const [customerSecurityBusy,setCustomerSecurityBusy]=useState(false);
  const [customerMode, setCustomerMode] = useState<"login"|"register">("register");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPassword, setCustomerPassword] = useState("");
  const [customerForgotMode, setCustomerForgotMode] = useState(false);
  const [customerResetToken, setCustomerResetToken] = useState("");
  const [customerResetPassword, setCustomerResetPassword] = useState("");
  const [customerResetConfirm, setCustomerResetConfirm] = useState("");
  const [customerResetNotice, setCustomerResetNotice] = useState("");
  const [passwordResetRequests, setPasswordResetRequests] = useState<any[]>([]);
  const [issuedResetLinks, setIssuedResetLinks] = useState<Record<string,string>>({});
  const [customerError, setCustomerError] = useState("");
  const [customerBusy, setCustomerBusy] = useState(false);
  const [customerOrders, setCustomerOrders] = useState<any[]>([]);
  const [customerRewards, setCustomerRewards] = useState<any>(null);
  const [customerDashboardBusy, setCustomerDashboardBusy] = useState(false);
  const [customerDashboardError, setCustomerDashboardError] = useState("");
  const [clientMenuOpen, setClientMenuOpen] = useState(false);
  const [notificationsExpanded, setNotificationsExpanded] = useState(false);
  const [activeAccountTarget, setActiveAccountTarget] = useState("profile");
  const [accountDetail,setAccountDetail]=useState<"profile"|"security"|"messages"|"notifications"|"orders"|"awards"|"privacy"|"appearance"|"language"|null>(null);
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [communityLeaderboard, setCommunityLeaderboard] = useState<any[]>([]);
  const [streamSubmissions,setStreamSubmissions]=useState<any[]>([]);
  const [customerStreamSubmissions,setCustomerStreamSubmissions]=useState<any[]>([]);
  const [streamQueue,setStreamQueue]=useState<any[]>([]);
  const [streamLeaderboardMode,setStreamLeaderboardMode]=useState<'artists'|'listeners'>('artists');
  const [leaderboardPeriod,setLeaderboardPeriod]=useState<'season'|'all'>('season');
  const [streamChatMessages,setStreamChatMessages]=useState<any[]>([]);
  const [streamChatDraft,setStreamChatDraft]=useState('');
  const [streamVoteTrack,setStreamVoteTrack]=useState<any>(null);
  const [streamVoteScore,setStreamVoteScore]=useState(5);
  const [dismissedStreamVotes,setDismissedStreamVotes]=useState<string[]>([]);
  const [communityRatingDraft, setCommunityRatingDraft] = useState<Record<string,number>>({});
  const [streamScoreDraft, setStreamScoreDraft] = useState<Record<string,number>>({});
  const [streamCommentDraft, setStreamCommentDraft] = useState<Record<string,string>>({});
  const [ratedCelebration, setRatedCelebration] = useState("");
  const [contractPointsToUse, setContractPointsToUse] = useState(0);
  const [embedParent, setEmbedParent] = useState("localhost");
  const [customerNotifications, setCustomerNotifications] = useState<any[]>([]);
  const [pushState, setPushState] = useState("checking");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState("");
  const [notificationTitle, setNotificationTitle] = useState("");
  const [notificationBody, setNotificationBody] = useState("");
  const [notificationTarget, setNotificationTarget] = useState("all");
  const [notificationUrl, setNotificationUrl] = useState("/");
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationStatus, setNotificationStatus] = useState("");
  const [notificationCustomers, setNotificationCustomers] = useState<Array<{id:string;name:string;email:string}>>([]);
  const [pushSubscriptionsCount, setPushSubscriptionsCount] = useState(0);

  const [portfolioDraft, setPortfolioDraft] = useState({title:"",artist:"ARTEMLINK",genre:"Hip-hop / Rap",description:""});
  const [portfolioOriginal, setPortfolioOriginal] = useState<File|null>(null);
  const [portfolioMixed, setPortfolioMixed] = useState<File|null>(null);
  const [portfolioReplaceFiles, setPortfolioReplaceFiles] = useState<Record<string,{original?:File|null;mixed?:File|null}>>({});
  const [socialLinks, setSocialLinks] = useState<Array<{id:string;platform:string;url:string}>>([]);
  const [socialDraft, setSocialDraft] = useState({platform:"Telegram",url:""});
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportName, setSupportName] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [supportBody, setSupportBody] = useState("");
  const [supportThreadId, setSupportThreadId] = useState("");
  const [supportMessages, setSupportMessages] = useState<ChatMessage[]>([]);
  const [supportReply, setSupportReply] = useState("");
  const [supportThreads, setSupportThreads] = useState<any[]>([]);
  const [auditEvents, setAuditEvents] = useState<any[]>([]);
  const [selectedSupportThread, setSelectedSupportThread] = useState("");
  const [orderChatId, setOrderChatId] = useState("");
  const [orderMessages, setOrderMessages] = useState<ChatMessage[]>([]);
  const [orderReply, setOrderReply] = useState("");
  const [contractDrafts, setContractDrafts] = useState<Record<string,{price:string;currency:string;dueDate:string;scope:string;revisions:string}>>({});
  const [viewContract, setViewContract] = useState<any>(null);
  const [contractOrderId, setContractOrderId] = useState("");
  const signatureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [signatureDrawn, setSignatureDrawn] = useState(false);
  const [service, setService] = useState("Сведение + мастеринг");
  const [serviceTab, setServiceTab] = useState<"mixing" | "distribution">("mixing");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [track, setTrack] = useState("");
  const [brief, setBrief] = useState("");
  const [streamDraft, setStreamDraft] = useState({artist:"",title:"",genre:"",link:"",comment:""});
  const [streamFile, setStreamFile] = useState<File|null>(null);
  const [streamConsent, setStreamConsent] = useState(false);
  const [streamBusy, setStreamBusy] = useState(false);
  const [distributionDraft, setDistributionDraft] = useState({releaseTitle:"",artist:"",featuredArtists:"",releaseType:"Single",genre:"",subgenre:"",language:"Русский",releaseDate:"",label:"",copyrightC:"",copyrightP:"",composer:"",lyricist:"",explicit:"Нет",territory:"Весь мир",platforms:"Spotify, Apple Music, YouTube Music, Deezer",upc:"",isrc:"",trackList:"",coverUrl:"",notes:""});
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [notice, setNotice] = useState("");
  const [contractOpen, setContractOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [ownerPreview, setOwnerPreview] = useState(false);
  const [ownerAuthenticated, setOwnerAuthenticated] = useState(false);
  const [ownerTab, setOwnerTab] = useState<"overview"|"distribution"|"stream"|"rewards">("overview");
  const [returnToDistribution, setReturnToDistribution] = useState(false);
  const [returnToStream, setReturnToStream] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerError, setOwnerError] = useState("");
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [currentOwnerPassword, setCurrentOwnerPassword] = useState("");
  const [newOwnerPassword, setNewOwnerPassword] = useState("");
  const [confirmOwnerPassword, setConfirmOwnerPassword] = useState("");
  const [passwordChangeMessage, setPasswordChangeMessage] = useState("");
  const [passwordChangeBusy, setPasswordChangeBusy] = useState(false);
  const [uploadDestination, setUploadDestination] = useState("");
  const [destinationMessage, setDestinationMessage] = useState("");
  const [serverSettings, setServerSettings] = useState<{memoryMb:number;cpuMode:"eco"|"balanced"|"performance";lanAccess:boolean}>({memoryMb:1536,cpuMode:"balanced",lanAccess:false});
  const [serverStatus, setServerStatus] = useState<{running:boolean;pid:number|null;memoryMb:number;cpuMode:string;lanAccess:boolean;lanAddresses:string[]}>({running:false,pid:null,memoryMb:1536,cpuMode:"balanced",lanAccess:false,lanAddresses:[]});
  const [serverSettingsMessage, setServerSettingsMessage] = useState("");
  const [serverSettingsBusy, setServerSettingsBusy] = useState(false);
  const [lanAccessDraft, setLanAccessDraft] = useState(false);
  const [versionLabels, setVersionLabels] = useState<Record<string,string>>({});
  const [versionFiles, setVersionFiles] = useState<Record<string,File | null>>({});
  const [versionBusy, setVersionBusy] = useState<string>("");
  const [orders, setOrders] = useState<StudioOrder[]>([]);
  const [archivedOrders, setArchivedOrders] = useState<StudioOrder[]>([]);
  const [showArchivedOrders, setShowArchivedOrders] = useState(false);
  const [onlineCustomers, setOnlineCustomers] = useState<any[]>([]);
  const [customerAccounts, setCustomerAccounts] = useState<any[]>([]);
  const [ownerAwardCustomer,setOwnerAwardCustomer]=useState("");
  const [ownerAwardTitle,setOwnerAwardTitle]=useState("");
  const [ownerAwardRarity,setOwnerAwardRarity]=useState("rare");
  const [ownerAwardPoints,setOwnerAwardPoints]=useState(25);
  const [ownerAwardId,setOwnerAwardId]=useState("");

  const t=(key:string)=>translations[locale][key]||translations.ru[key]||key;

  useEffect(() => {
    if(initialSection==='stream')setSection('stream');
  },[initialSection]);

  useEffect(()=>{
    const saved=window.localStorage.getItem('artemlink-locale') as Locale|null;
    const browser=(navigator.language||'ru').slice(0,2);
    const detected=saved||(browser==='en'||browser==='kk'||browser==='uk'?browser:'ru') as Locale;
    setLocale(detected);
  },[]);

  useEffect(()=>{
    document.documentElement.lang=locale;
    window.localStorage.setItem('artemlink-locale',locale);
  },[locale]);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("artemlink-theme");
    const initialTheme = savedTheme === "light" ? "light" : "dark";
    setTheme(initialTheme);
    document.documentElement.dataset.theme = initialTheme;
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("artemlink-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!profileCropUrl || !cropCanvasRef.current) return;
    const canvas = cropCanvasRef.current;
    const context = canvas.getContext("2d");
    if (!context) return;
    const image = new window.Image();
    image.onload = () => {
      const size = canvas.width;
      const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight) * profileCropZoom;
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      context.clearRect(0, 0, size, size);
      context.drawImage(image, (size - width) / 2 + profileCropOffset.x, (size - height) / 2 + profileCropOffset.y, width, height);
    };
    image.src = profileCropUrl;
  }, [profileCropUrl, profileCropZoom, profileCropOffset]);

  useEffect(() => {
    const reset = new URLSearchParams(window.location.hash.slice(1)).get("reset") || new URLSearchParams(window.location.search).get("reset");
    if (reset) { setCustomerResetToken(reset); setSection("client"); }
    setIsDesktopApp(typeof window !== "undefined" && "artemlinkDesktop" in window);
    setEmbedParent(window.location.hostname);
    fetch("/api/auth/me").then(r => r.json()).then(data => {
      setOwnerAuthenticated(Boolean(data.authenticated));
      setSetupRequired(Boolean(data.setupRequired));
    }).catch(() => {});
    fetch("/api/customer/me").then(r=>r.json()).then(data=>{if(data.customer){setCustomer(data.customer);setProfileName(data.customer.name);setProfileBio(data.customer.bio||'');setDisplayedRewards((data.customer.displayedRewards||'').split(',').filter(Boolean));setName(data.customer.name);setEmail(data.customer.email);}}).catch(()=>{});
    fetch("/api/portfolio").then(r=>r.json()).then(data=>setSamples(data.samples||[])).catch(()=>{});
    fetch("/api/socials").then(r=>r.json()).then(data=>setSocialLinks(data.links||[])).catch(()=>{});
    try { const saved=localStorage.getItem("artemlink_support_thread"); if(saved) loadSupportMessages(saved); } catch {}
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
    const response = await fetch("/api/orders", { cache: "no-store" });
    if (response.ok) { const data = await response.json(); setOrders(data.orders || []); setArchivedOrders(data.archivedOrders || []); }
    await loadStreamSubmissions();
  }
  async function loadStreamSubmissions(){const r=await fetch('/api/admin/stream/queue',{cache:'no-store'});if(r.ok){const d=await r.json();setStreamSubmissions(d.submissions||[]);}}
  async function loadCustomerStreamSubmissions(){const r=await fetch('/api/customer/stream',{cache:'no-store'});if(r.ok){const d=await r.json();setCustomerStreamSubmissions(d.submissions||[]);}}
  async function changeStreamStatus(id:string,status:string){const r=await fetch('/api/admin/stream/queue',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,status})});if(!r.ok){setOwnerError('Не удалось изменить статус трека.');return;}await loadStreamSubmissions();}
  async function loadStreamQueue(){const r=await fetch('/api/stream/queue',{cache:'no-store'});if(r.ok){const d=await r.json();const q=d.queue||[];setStreamQueue(q);if(customer&&!streamVoteTrack){const pending=q.find((x:any)=>x.hostScore!==null&&x.hostScore!==undefined&&x.myScore==null&&x.customerId!==customer.id&&!dismissedStreamVotes.includes(x.id)&&['В эфире','Прослушан'].includes(x.status));if(pending){setStreamVoteTrack(pending);setStreamVoteScore(5);}}}}
  async function loadStreamChat(){const r=await fetch('/api/stream/chat',{cache:'no-store'});if(r.ok){const d=await r.json();setStreamChatMessages(d.messages||[]);}}
  async function sendStreamChat(){if(!streamChatDraft.trim())return;if(!customer){setCustomerError('Войди в аккаунт, чтобы писать в чат.');setSection('client');return;}const r=await fetch('/api/stream/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:streamChatDraft})});const d=await r.json();if(!r.ok){setNotice(d.error||'Не удалось отправить сообщение.');return;}setStreamChatDraft('');await loadStreamChat();}
  async function submitStreamTrack(priority=false){if(priority){window.location.href='/stream/payment';return;}if(!customer){setReturnToStream(true);setCustomerError('Войди или зарегистрируйся, чтобы отправить трек.');setSection('client');return;}if(!streamConsent||!streamFile||!streamDraft.title.trim()||!streamDraft.artist.trim()){setNotice('Заполни название, исполнителя, прикрепи аудио и подтверди права на трек.');return;}if(streamFile.size>100*1024*1024||!(/\.(wav|mp3|flac|aiff?)$/i.test(streamFile.name))){setNotice('Выбери WAV, MP3, FLAC или AIFF размером не более 100 МБ.');return;}setStreamBusy(true);setNotice('Загружаем трек…');try{const response=await fetch('/api/stream/submissions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:streamDraft.title.trim(),artist:streamDraft.artist.trim(),genre:streamDraft.genre.trim(),profileUrl:streamDraft.link.trim(),comment:streamDraft.comment.trim(),consent:true})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Не удалось создать заявку.');const form=new FormData();form.append('uploadToken',data.submission.uploadToken);form.append('files',streamFile,streamFile.name);const upload=await fetch('/api/stream/submissions/'+data.submission.id+'/files',{method:'POST',body:form});const uploaded=await upload.json();if(!upload.ok)throw new Error(uploaded.error||'Не удалось загрузить аудио.');setNotice('Трек добавлен в очередь прослушки.');setStreamDraft({artist:'',title:'',genre:'',link:'',comment:''});setStreamFile(null);setStreamConsent(false);await loadStreamQueue();await loadCustomerStreamSubmissions();}catch(e){setNotice(e instanceof Error?e.message:'Не удалось отправить трек.');}finally{setStreamBusy(false);}}
  async function submitStreamVote(){if(!streamVoteTrack)return;const r=await fetch('/api/stream/ratings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({submissionId:streamVoteTrack.id,score:streamVoteScore})});const d=await r.json();if(!r.ok){setNotice(d.error||'Не удалось сохранить оценку.');return;}setStreamVoteTrack(null);await loadStreamQueue();await loadStreamLeaderboard();if(d.earned)setNotice('+1 SP за оценку!');}
  async function loadStreamLeaderboard(){const r=await fetch('/api/stream/ratings?mode='+streamLeaderboardMode,{cache:'no-store'});if(r.ok){const d=await r.json();setCommunityLeaderboard(d.leaderboard||[]);}}
  async function loadPasswordResetRequests() {
    const response = await fetch("/api/admin/password-resets", { cache: "no-store" });
    if (response.ok) { const data = await response.json(); setPasswordResetRequests(data.requests || []); }
  }
  async function issuePasswordResetLink(requestId: string) {
    const response = await fetch("/api/admin/password-resets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId }) });
    const data = await response.json();
    if (!response.ok) { setOwnerError(data.error || "Не удалось создать ссылку восстановления."); return; }
    const currentUrl = new URL(window.location.origin);
    const localHost = currentUrl.hostname === "localhost" || currentUrl.hostname === "127.0.0.1";
    const recoveryOrigin = localHost && serverStatus.lanAddresses?.[0] ? `http://${serverStatus.lanAddresses[0]}:3217` : window.location.origin;
    const link = `${recoveryOrigin}/#reset=${encodeURIComponent(data.token)}`;
    setIssuedResetLinks(current => ({ ...current, [requestId]: link }));
    try { await navigator.clipboard.writeText(link); setOwnerError("Одноразовая ссылка скопирована. Передай её владельцу аккаунта; срок действия — 30 минут."); }
    catch { setOwnerError(`Ссылка создана. Скопируй её и передай пользователю: ${link}`); }
    await loadPasswordResetRequests();
  }
  async function loadCustomerAccounts() {
    const response = await fetch("/api/admin/customers", { cache: "no-store" });
    if (response.ok) { const data = await response.json(); setCustomerAccounts(data.customers || []); }
  }
  async function grantOwnerAward(){
    if(!ownerAwardCustomer||!ownerAwardTitle.trim())return;
    await fetch('/api/admin/rewards',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({customerId:ownerAwardCustomer,awardId:'owner_'+Date.now(),title:ownerAwardTitle,rarity:ownerAwardRarity,points:ownerAwardPoints,icon:'trophy'})});
    setOwnerAwardTitle('');
  }
  async function revokeOwnerAward(){
    if(!ownerAwardCustomer||!ownerAwardId.trim())return;
    await fetch('/api/admin/rewards',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'revoke',customerId:ownerAwardCustomer,awardId:ownerAwardId})});
    setOwnerAwardId('');
  }
  async function loadOnlineCustomers() {
    const response = await fetch("/api/admin/online", { cache: "no-store" });
    if (response.ok) { const data = await response.json(); setOnlineCustomers(data.customers || []); }
  }
  async function archiveOrder(id: string, archived: boolean) {
    const response = await fetch(`/api/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived }) });
    const data = await response.json();
    if (!response.ok) { setOwnerError(data.error || "Не удалось изменить архив заказа."); return; }
    await loadOrders();
  }

  async function loadCustomerNotifications() {
    const response = await fetch("/api/customer/notifications", { cache: "no-store" });
    if (response.ok) { const data = await response.json(); setCustomerNotifications(data.notifications || []); }
  }
  async function loadDirectConversations(search=directSearch) {
    const response=await fetch(`/api/customer/messages?search=${encodeURIComponent(search)}`,{cache:'no-store'});
    if(response.ok){const data=await response.json();setDirectConversations(data.conversations||[]);}
  }
  async function openDirectConversation(id:string) {
    setActiveConversation(id);
    const response=await fetch(`/api/customer/messages?with=${encodeURIComponent(id)}`,{cache:'no-store'});
    if(response.ok){const data=await response.json();setDirectMessages(data.messages||[]);}
  }
  async function sendDirectMessage() {
    if(!activeConversation||!directDraft.trim())return;
    const response=await fetch('/api/customer/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recipientId:activeConversation,body:directDraft})});
    if(response.ok){const data=await response.json();setDirectMessages(data.messages||[]);setDirectDraft('');void loadDirectConversations();}
  }
  async function openPublicProfile(id:string) {
    const response=await fetch(`/api/customer/public/${encodeURIComponent(id)}`,{cache:'no-store'});
    if(response.ok){const data=await response.json();setPublicProfile(data.profile);}
  }
  async function markNotificationRead(id: string) {
    await fetch("/api/customer/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    await loadCustomerNotifications();
  }
  function decodePushKey(value: string) {
    const padded = value + "=".repeat((4 - value.length % 4) % 4);
    const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    return new Uint8Array(Array.from(raw).map(character => character.charCodeAt(0)));
  }
  async function enablePushNotifications() {
    setPushBusy(true); setPushMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) throw new Error("Этот браузер не поддерживает push-уведомления.");
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
      if (isIOS && !isStandalone) throw new Error("На iPhone сначала нажми «Поделиться», затем «На экран Домой», открой установленное приложение и включи push там.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error(permission === "denied" ? "Разрешение на уведомления заблокировано в настройках браузера." : "Разрешение на уведомления не выдано.");
      const keyResponse = await fetch("/api/customer/push", { cache: "no-store" });
      const keyData = await keyResponse.json();
      if (!keyResponse.ok || !keyData.publicKey) throw new Error(keyData.error || "Не удалось получить ключ push.");
      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodePushKey(keyData.publicKey) as BufferSource });
      const response = await fetch("/api/customer/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить push-подписку.");
      setPushState("enabled"); setPushMessage("Готово! Уведомления включены на этом устройстве.");
    } catch (error) { setPushMessage(error instanceof Error ? error.message : "Не удалось включить push-уведомления."); }
    finally { setPushBusy(false); }
  }
  async function disablePushNotifications() {
    setPushBusy(true); setPushMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/customer/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
      setPushState("off"); setPushMessage("Push-уведомления отключены на этом устройстве.");
    } catch (error) { setPushMessage(error instanceof Error ? error.message : "Не удалось отключить push."); }
    finally { setPushBusy(false); }
  }
  async function loadNotificationSettings() {
    const response = await fetch("/api/admin/notifications", { cache: "no-store" });
    if (response.ok) {
      const data = await response.json();
      setNotificationCustomers(data.customers || []);
      setPushSubscriptionsCount(data.pushSubscriptions || 0);
    }
  }
  async function sendNotification() {
    setNotificationBusy(true); setNotificationStatus("");
    try {
      const response = await fetch("/api/admin/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: notificationTitle, body: notificationBody, target: notificationTarget, url: notificationUrl }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось отправить уведомление.");
      setNotificationStatus(`Отправлено: ${data.recipients} · push доставлен: ${data.pushSent} · уведомлений в кабинете: ${data.inApp}.`);
      setNotificationTitle(""); setNotificationBody(""); setNotificationUrl("/");
      await loadNotificationSettings();
    } catch (error) { setNotificationStatus(error instanceof Error ? error.message : "Ошибка отправки уведомления."); }
    finally { setNotificationBusy(false); }
  }

  async function requestCustomerPasswordReset() {
    setCustomerResetNotice("");
    if (!/^\S+@\S+\.\S+$/.test(customerEmail.trim())) { setCustomerResetNotice("Укажи корректный e-mail аккаунта."); return; }
    try {
      const response = await fetch("/api/customer/password/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: customerEmail.trim() }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось отправить запрос.");
      setCustomerResetNotice(data.message || "Запрос передан администратору.");
    } catch (error) { setCustomerResetNotice(error instanceof Error ? error.message : "Ошибка запроса."); }
  }
  async function completeCustomerPasswordReset() {
    setCustomerResetNotice("");
    if (customerResetPassword.length < 12 || customerResetPassword !== customerResetConfirm) { setCustomerResetNotice("Пароль должен быть не короче 12 символов, а подтверждение должно совпадать."); return; }
    try {
      const response = await fetch("/api/customer/password/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: customerResetToken, password: customerResetPassword }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось изменить пароль.");
      setCustomerResetPassword(""); setCustomerResetConfirm(""); setCustomerResetToken(""); setCustomerMode("login");
      window.history.replaceState({}, "", window.location.pathname);
      setCustomerResetNotice(data.message || "Пароль изменён. Войди с новым паролем.");
    } catch (error) { setCustomerResetNotice(error instanceof Error ? error.message : "Ошибка восстановления."); }
  }
  async function customerAuth() {
    setCustomerBusy(true); setCustomerError("");
    try {
      const response=await fetch(customerMode==="register"?"/api/customer/register":"/api/customer/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:customerName,email:customerEmail,password:customerPassword})});
      const data=await response.json(); if(!response.ok)throw new Error(data.error||"Не удалось войти.");
      setCustomerNotifications([]);setCustomer(data.customer);setProfileName(data.customer.name);setName(data.customer.name);setEmail(data.customer.email);setCustomerPassword("");await loadCustomerOrders();if(returnToDistribution){setReturnToDistribution(false);setSection("distribution");}else if(returnToStream){setReturnToStream(false);setSection("stream");}
    } catch(e){setCustomerError(e instanceof Error?e.message:"Ошибка входа.");} finally{setCustomerBusy(false);}
  }
  function startAvatarCrop(file:File|null){
    if(!file)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){setNotice('Выбери PNG, JPG или WebP.');return;}
    if(file.size>15*1024*1024){setNotice('Для кадрирования выбери изображение размером до 15 МБ.');return;}
    if(profileCropUrl)URL.revokeObjectURL(profileCropUrl);
    setProfileCropUrl(URL.createObjectURL(file));setProfileCropZoom(1);setProfileCropOffset({x:0,y:0});
  }
  function closeAvatarCrop(){if(profileCropUrl)URL.revokeObjectURL(profileCropUrl);setProfileCropUrl('');cropDragRef.current=null;}
  async function applyAvatarCrop(){
    if(!profileCropUrl)return;
    try {
      const cropped=await new Promise<File>((resolve,reject)=>{
        const image=new window.Image();
        image.onerror=()=>reject(new Error('Не удалось открыть изображение.'));
        image.onload=()=>{
          const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
          const context=canvas.getContext('2d');if(!context){reject(new Error('Кадрирование недоступно в этом браузере.'));return;}
          const scale=Math.max(canvas.width/image.naturalWidth,canvas.height/image.naturalHeight)*profileCropZoom;
          const width=image.naturalWidth*scale,height=image.naturalHeight*scale,ratio=canvas.width/280;
          context.drawImage(image,(canvas.width-width)/2+profileCropOffset.x*ratio,(canvas.height-height)/2+profileCropOffset.y*ratio,width,height);
          canvas.toBlob(blob=>blob?resolve(new File([blob],'avatar-cropped.jpg',{type:'image/jpeg'})):reject(new Error('Не удалось подготовить аватар.')),'image/jpeg',.9);
        };
        image.src=profileCropUrl;
      });
      setProfileAvatar(cropped);closeAvatarCrop();await saveCustomerProfile(cropped);
    } catch(error){setNotice(error instanceof Error?error.message:'Не удалось кадрировать аватар.');}
  }
  async function saveCustomerProfile(avatarOverride?:File){
    if(!customer)return;
    const uploadAvatar=avatarOverride||profileAvatar;
    if(uploadAvatar&&!avatarOverride&&!uploadAvatar.name.startsWith('avatar-cropped-')){startAvatarCrop(uploadAvatar);return;}
    const form=new FormData();form.append('name',profileName);form.append('bio',profileBio);form.append('displayedRewards',displayedRewards.join(','));if(uploadAvatar)form.append('avatar',uploadAvatar);setProfileBusy(true);
    try{const r=await fetch('/api/customer/profile',{method:'POST',body:form});const d=await r.json();if(!r.ok)throw new Error(d.error||'Не удалось сохранить профиль.');setCustomer(d.customer);setName(d.customer.name);setProfileAvatar(null);setNotice('Профиль обновлён.');}
    catch(e){setNotice(e instanceof Error?e.message:'Ошибка профиля.');}finally{setProfileBusy(false);}
  }
  async function changeCustomerPassword(){
    setCustomerSecurityMessage('');
    if(customerNewPassword.length<12||customerNewPassword!==customerConfirmPassword){setCustomerSecurityMessage('Новый пароль должен быть не короче 12 символов, а подтверждение должно совпадать.');return;}
    setCustomerSecurityBusy(true);
    try{
      const r=await fetch('/api/customer/password/change',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword:customerCurrentPassword,newPassword:customerNewPassword})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||'Не удалось изменить пароль.');
      setCustomer(null);setCustomerOrders([]);setCustomerNotifications([]);setCustomerCurrentPassword('');setCustomerNewPassword('');setCustomerConfirmPassword('');setCustomerSecurityMessage(d.message||'Пароль изменён. Войди снова.');setCustomerError(d.message||'Пароль изменён. Войди снова.');
      setCustomerMode('login');
    }catch(error){setCustomerSecurityMessage(error instanceof Error?error.message:'Ошибка смены пароля.');}
    finally{setCustomerSecurityBusy(false);}
  }
  async function customerLogout(){await fetch("/api/customer/logout",{method:"POST"});setCustomer(null);setCustomerOrders([]);setCustomerNotifications([]);setOrderChatId("");setOrderMessages([]);setClientMenuOpen(false);}
  async function loadClientDashboard() {
    if (!customer) return;
    setCustomerDashboardBusy(true);
    setCustomerDashboardError("");
    try {
      const responses = await Promise.all([
        fetch("/api/customer/orders", { cache: "no-store" }),
        fetch("/api/customer/stream", { cache: "no-store" }),
        fetch("/api/customer/rewards", { cache: "no-store" }),
        fetch("/api/customer/notifications", { cache: "no-store" })
      ]);
      if (responses.some(response => !response.ok)) throw new Error(t("dashboardLoadError"));
      const [ordersData, streamData, rewardsData, notificationsData] = await Promise.all(responses.map(response => response.json()));
      setCustomerOrders(ordersData.orders || []);
      setCustomerStreamSubmissions(streamData.submissions || []);
      setCustomerRewards(rewardsData);
      setCustomerNotifications(notificationsData.notifications || []);
    } catch (error) {
      setCustomerDashboardError(error instanceof Error ? error.message : t("dashboardLoadError"));
    } finally {
      setCustomerDashboardBusy(false);
    }
  }
  function navigateAccount(target:string) {
    setClientMenuOpen(false);
    setActiveAccountTarget(target);
    setAccountDetail(null);
    if (target === "distribution") { setSection("distribution"); return; }
    if (target === "stream") { setSection("stream"); return; }
    if (target === "support") { setSupportOpen(true); return; }
    if (target === "appearance") { setAccountDetail("appearance"); setAccountTab("profile"); return; }
    if (target === "language") { setAccountDetail("language"); setAccountTab("profile"); return; }
    if (target === "logout") { void customerLogout(); return; }
    if (target === "privacy") {
      setAccountDetail("privacy");
      setAccountTab("security");
      window.setTimeout(() => document.getElementById("customer-security-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
      return;
    }
    if (target === "settings") {
      setAccountDetail("security");
      setAccountTab("security");
      window.setTimeout(() => document.getElementById("customer-security-card")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
      return;
    }
    if (target === "notifications") {
      setAccountDetail("notifications");
      setAccountTab("profile");
      setNotificationsExpanded(true);
      void loadCustomerNotifications();
      window.setTimeout(() => document.getElementById("customer-notifications")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
      return;
    }
    if(target==="profile"){setAccountDetail("profile");setAccountTab("profile");}
    if(target==="awards"){setAccountDetail("awards");setAccountTab("profile");}
    if(target==="orders"){setAccountDetail("orders");setAccountTab("profile");}
    if(target==="messages"){setAccountDetail("messages");setAccountTab("messages");void loadDirectConversations();}
    const destinations:Record<string,string> = { profile:"customer-profile-editor", orders:"customer-orders", awards:"customer-rewards-details" };
    const destination = destinations[target];
    if (destination) window.setTimeout(()=>document.getElementById(destination)?.scrollIntoView({ behavior: "smooth", block: "start" }),0);
  }
  async function loadCustomerOrders(){const r=await fetch("/api/customer/orders");if(r.ok){const d=await r.json();setCustomerOrders(d.orders||[]);}}
  async function loadCustomerRewards(){const r=await fetch("/api/customer/rewards",{cache:"no-store"});if(r.ok)setCustomerRewards(await r.json());}
  async function claimAchievement(achievementId:string){const r=await fetch("/api/customer/rewards",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({achievementId})});const d=await r.json();if(!r.ok){setNotice(d.error||"Не удалось забрать награду.");return;}setCustomerRewards(d.rewards);setNotice("Награда получена: +"+d.points+" SP.");}
  async function loadCommunityLeaderboard(){const r=await fetch("/api/stream/ratings",{cache:"no-store"});if(r.ok){const d=await r.json();setCommunityLeaderboard(d.leaderboard||[]);}}
  async function rateCommunityMember(targetId:string){const score=communityRatingDraft[targetId]||5;const r=await fetch("/api/stream/ratings",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({targetId,score})});const d=await r.json();if(!r.ok){setNotice(d.error||"Не удалось сохранить оценку.");return;}setCommunityLeaderboard(d.leaderboard||[]);setNotice("Оценка участника сохранена.");}
  async function saveStreamRating(submissionId:string){const score=streamScoreDraft[submissionId]||8;const comment=streamCommentDraft[submissionId]||"";const r=await fetch('/api/admin/stream/rating',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({submissionId,score,comment})});const d=await r.json();if(!r.ok){setOwnerError(d.error||'Не удалось сохранить оценку.');return;}setRatedCelebration(submissionId);window.setTimeout(()=>setRatedCelebration(current=>current===submissionId?'':current),900);await loadStreamSubmissions();await loadStreamQueue();}
  async function loadOrderChat(id:string){const r=await fetch(`/api/orders/${id}/chat`);const d=await r.json();if(r.ok){setOrderChatId(id);setOrderMessages(d.messages||[]);}else setNotice(d.error||"Чат недоступен.");}
  async function sendOrderMessage(){if(!orderChatId||!orderReply.trim())return;const r=await fetch(`/api/orders/${orderChatId}/chat`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({body:orderReply})});const d=await r.json();if(!r.ok){setNotice(d.error||"Не удалось отправить сообщение.");return;}setOrderReply("");await loadOrderChat(orderChatId);}
  async function loadSupportMessages(id:string){const r=await fetch(`/api/support/${id}`);const d=await r.json();if(r.ok){setSupportThreadId(id);setSupportMessages(d.messages||[]);}else {setSupportThreadId("");try{localStorage.removeItem("artemlink_support_thread");}catch{}setNotice(d.error||"Не удалось открыть обращение.");}}
  async function submitSupport(){const r=await fetch("/api/support",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:supportName,email:supportEmail,body:supportBody})});const d=await r.json();if(!r.ok){setNotice(d.error||"Не удалось отправить обращение.");return;}try{localStorage.setItem("artemlink_support_thread",d.threadId);}catch{}setSupportBody("");await loadSupportMessages(d.threadId);}
  async function sendSupportReply(){if(!supportThreadId||!supportReply.trim())return;const r=await fetch(`/api/support/${supportThreadId}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({body:supportReply})});const d=await r.json();if(!r.ok){setNotice(d.error||"Не удалось отправить сообщение.");return;}setSupportReply("");await loadSupportMessages(supportThreadId);}
  async function loadSupportThreads(){const r=await fetch("/api/support");if(r.ok){const d=await r.json();setSupportThreads(d.threads||[]);}}
  async function loadAuditEvents(){const r=await fetch("/api/admin/audit");if(r.ok){const d=await r.json();setAuditEvents(d.events||[]);}}
  async function loadAdminSupport(id:string){const r=await fetch(`/api/support/${id}`);const d=await r.json();if(r.ok){setSelectedSupportThread(id);setSupportMessages(d.messages||[]);}}
  async function sendAdminSupportReply(){if(!selectedSupportThread||!supportReply.trim())return;const r=await fetch(`/api/support/${selectedSupportThread}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({body:supportReply})});if(r.ok){setSupportReply("");await loadAdminSupport(selectedSupportThread);}}
  async function addPortfolio(){if(!portfolioDraft.title.trim()||!portfolioDraft.genre.trim()||(!portfolioOriginal&&!portfolioMixed)){setOwnerError("Укажи название, жанр и хотя бы один аудиофайл.");return;}const f=new FormData();Object.entries(portfolioDraft).forEach(([k,v])=>f.append(k,String(v)));if(portfolioOriginal)f.append("original",portfolioOriginal);if(portfolioMixed)f.append("mixed",portfolioMixed);const r=await fetch("/api/admin/portfolio",{method:"POST",body:f});const d=await r.json();if(!r.ok){setOwnerError(d.error||"Не удалось добавить пример.");return;}setPortfolioDraft({title:"",artist:"ARTEMLINK",genre:"Hip-hop / Rap",description:""});setPortfolioOriginal(null);setPortfolioMixed(null);const list=await fetch("/api/portfolio").then(x=>x.json());setSamples(list.samples||[]);}
  async function removePortfolio(id:string){if(!confirm("Удалить пример из портфолио?"))return;const r=await fetch("/api/admin/portfolio",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})});if(r.ok)setSamples(samples.filter(x=>x.id!==id));}
  async function savePortfolioEdit(sample:Sample){const f=new FormData();f.append("id",sample.id);f.append("title",sample.title);f.append("artist",sample.artist);f.append("genre",sample.genre);f.append("description",sample.description||"");f.append("active","true");const replacements=portfolioReplaceFiles[sample.id];if(replacements?.original)f.append("original",replacements.original);if(replacements?.mixed)f.append("mixed",replacements.mixed);const r=await fetch("/api/admin/portfolio",{method:"PATCH",body:f});const d=await r.json();if(!r.ok){setOwnerError(d.error||"Не удалось обновить пример.");return;}setPortfolioReplaceFiles(v=>({...v,[sample.id]:{}}));const list=await fetch("/api/admin/portfolio").then(x=>x.json());setSamples(list.samples||[]);}
  async function saveSocialLinks(){const r=await fetch("/api/socials",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({links:socialLinks})});const d=await r.json();if(!r.ok){setOwnerError(d.error||"Не удалось сохранить соцсети.");return;}setSocialLinks(d.links||[]);}
  async function saveOrderContract(id:string){const draft=contractDrafts[id];if(!draft){setOwnerError("Заполни условия договора.");return;}const r=await fetch(`/api/orders/${id}/contract`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});const d=await r.json();if(!r.ok){setOwnerError(d.error||"Не удалось сохранить договор.");return;}setOwnerError("Условия договора сохранены. Клиент сможет увидеть и принять их в личном кабинете.");}
  async function markOrderPaid(id:string,paymentStatus:string){const r=await fetch(`/api/orders/${id}/payment`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({paymentStatus})});if(!r.ok){setOwnerError("Не удалось изменить оплату.");return;}await loadOrders();}
  async function showCustomerContract(id:string){const r=await fetch(`/api/orders/${id}/contract`);const d=await r.json();if(!r.ok){setNotice(d.error||"Договор не найден.");return;}setContractOrderId(id);setContractPointsToUse(customerOrders.find(o=>o.id===id)?.pointsUsed||0);setSignatureDrawn(false);setViewContract(d.contract);}
  function signaturePoint(event: PointerEvent<HTMLCanvasElement>) { const rect=event.currentTarget.getBoundingClientRect(); return { x:(event.clientX-rect.left)*(event.currentTarget.width/rect.width), y:(event.clientY-rect.top)*(event.currentTarget.height/rect.height) }; }
  function beginSignature(event: PointerEvent<HTMLCanvasElement>) { event.preventDefault(); const canvas=event.currentTarget; canvas.setPointerCapture(event.pointerId); const ctx=canvas.getContext("2d"); if(!ctx)return; const point=signaturePoint(event); ctx.strokeStyle="#111";ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";ctx.beginPath();ctx.moveTo(point.x,point.y);setSignatureDrawn(true); }
  function moveSignature(event: PointerEvent<HTMLCanvasElement>) { const canvas=event.currentTarget; if(!canvas.hasPointerCapture(event.pointerId))return; const ctx=canvas.getContext("2d");if(!ctx)return;const point=signaturePoint(event);ctx.lineTo(point.x,point.y);ctx.stroke(); }
  function endSignature(event: PointerEvent<HTMLCanvasElement>) { const canvas=event.currentTarget;if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId); }
  function clearSignature() { const canvas=signatureCanvasRef.current;if(canvas){const ctx=canvas.getContext("2d");ctx?.clearRect(0,0,canvas.width,canvas.height);}setSignatureDrawn(false); }
  async function acceptCustomerContract(){if(!viewContract?.versionHash||!contractOrderId)return;const canvas=signatureCanvasRef.current;if(!canvas||!signatureDrawn){setNotice("Оставь подпись в поле перед подтверждением договора.");return;}const signatureData=canvas.toDataURL("image/png");const r=await fetch(`/api/orders/${contractOrderId}/contract`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({versionHash:viewContract.versionHash,signatureData,pointsToUse:contractPointsToUse})});const d=await r.json();if(!r.ok){setNotice(d.error||"Не удалось подписать договор.");return;}setViewContract({...viewContract,acceptedAt:d.acceptedAt,signatureData});setSignatureDrawn(false);await loadCustomerOrders();await loadCustomerRewards();}

  async function loadUploadDestination() {
    const response = await fetch("/api/settings/upload-destination");
    if (response.ok) { const data = await response.json(); setUploadDestination(data.destination || ""); }
  }

  async function loadServerSettings() {
    if (!window.artemlinkDesktop) return;
    try {
      const [settings, status] = await Promise.all([window.artemlinkDesktop.getServerSettings(), window.artemlinkDesktop.getServerStatus()]);
      setServerSettings(settings); setServerStatus(status); setLanAccessDraft(settings.lanAccess === true);
    } catch { setServerSettingsMessage("Не удалось получить параметры локального сервера."); }
  }

  async function saveServerSettings() {
    if (!window.artemlinkDesktop) return;
    setServerSettingsBusy(true); setServerSettingsMessage("");
    try {
      const result = await window.artemlinkDesktop.saveServerSettings({...serverSettings,lanAccess:lanAccessDraft});
      setServerSettingsMessage(result.message || (result.ok ? "Сохранено." : "Не удалось сохранить."));
      await loadServerSettings();
    } catch { setServerSettingsMessage("Ошибка сохранения настроек сервера."); }
    finally { setServerSettingsBusy(false); }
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

  async function changeOwnerPassword() {
    setPasswordChangeMessage("");
    if (newOwnerPassword.length < 12 || newOwnerPassword !== confirmOwnerPassword) {
      setPasswordChangeMessage("Новый пароль должен быть не короче 12 символов, а подтверждение должно совпадать.");
      return;
    }
    setPasswordChangeBusy(true);
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: currentOwnerPassword,
          newPassword: newOwnerPassword,
          confirmPassword: confirmOwnerPassword
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось изменить пароль.");
      setCurrentOwnerPassword("");
      setNewOwnerPassword("");
      setConfirmOwnerPassword("");
      setPasswordChangeMessage("Пароль изменён. Все остальные сессии владельца завершены.");
    } catch (error) {
      setPasswordChangeMessage(error instanceof Error ? error.message : "Ошибка смены пароля.");
    } finally {
      setPasswordChangeBusy(false);
    }
  }

  useEffect(() => { if (section === "owner" && ownerAuthenticated) { loadOrders(); loadOnlineCustomers(); loadCustomerAccounts(); loadPasswordResetRequests(); loadUploadDestination(); loadServerSettings(); loadSupportThreads(); loadAuditEvents(); fetch("/api/admin/portfolio").then(r=>r.json()).then(d=>setSamples(d.samples||[])).catch(()=>{}); } }, [section, ownerAuthenticated]);
  useEffect(() => {
    if (section !== "owner" || !ownerAuthenticated) return;
    const timer = window.setInterval(() => { void loadOnlineCustomers(); }, 15000);
    return () => window.clearInterval(timer);
  }, [section, ownerAuthenticated]);
  useEffect(() => { if(section === 'client' && customer) void loadClientDashboard(); }, [section,customer]);
  useEffect(() => { if(section === 'home') void loadStreamLeaderboard(); },[section,streamLeaderboardMode]);
  useEffect(() => { if(section !== 'stream') return;const source=new EventSource('/api/stream/events?mode='+streamLeaderboardMode);source.onmessage=(event)=>{try{const data=JSON.parse(event.data);const q=data.queue||[];setStreamQueue(q);setCommunityLeaderboard(data.leaderboard||[]);setStreamChatMessages(data.chat||[]);if(customer&&!streamVoteTrack){const pending=q.find((x:any)=>x.hostScore!==null&&x.hostScore!==undefined&&x.myScore==null&&x.customerId!==customer.id&&!dismissedStreamVotes.includes(x.id)&&['В эфире','Прослушан'].includes(x.status));if(pending){setStreamVoteTrack(pending);setStreamVoteScore(5);}}}catch{}};return()=>source.close(); }, [section,customer?.id,streamLeaderboardMode,dismissedStreamVotes,streamVoteTrack?.id]);
  useEffect(() => {
    if (!customer || section !== "client") return;
    void loadCustomerNotifications();
    const timer = window.setInterval(() => { void loadCustomerNotifications(); }, 30000);
    return () => window.clearInterval(timer);
  }, [section, customer?.id]);
  useEffect(() => {
    if (!customer || section !== "client") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setPushState("unsupported"); return; }
    if (Notification.permission === "denied") { setPushState("denied"); return; }
    navigator.serviceWorker.getRegistration("/").then(async registration => {
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription && Notification.permission === "granted") {
        const response = await fetch("/api/customer/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
        setPushState(response.ok ? "enabled" : "off");
      } else setPushState("off");
    }).catch(() => setPushState("off"));
  }, [section, customer?.id]);
  useEffect(() => {
    if (section === "owner" && ownerAuthenticated) void loadNotificationSettings();
  }, [section, ownerAuthenticated]);

  useEffect(() => { if (!viewContract?.versionHash) return; setSignatureDrawn(false); const canvas=signatureCanvasRef.current; if(canvas){const ctx=canvas.getContext("2d");ctx?.clearRect(0,0,canvas.width,canvas.height);} }, [viewContract?.versionHash]);
  useEffect(() => {
    if (!customer) return;
    const ping = () => fetch("/api/customer/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: section }) }).catch(() => {});
    void ping();
    const timer = window.setInterval(ping, 25000);
    return () => window.clearInterval(timer);
  }, [customer?.id, section]);
  useEffect(() => { if(supportOpen && supportThreadId) loadSupportMessages(supportThreadId); }, [supportOpen]);

  // Keep both project and support chats fresh while they are open.
  useEffect(() => {
    if (!orderChatId) return;
    const refresh = async () => {
      const response = await fetch(`/api/orders/${orderChatId}/chat`, { cache: "no-store" });
      if (response.ok) { const data = await response.json(); setOrderMessages(data.messages || []); }
    };
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    return () => window.clearInterval(timer);
  }, [orderChatId]);

  useEffect(() => {
    if (!supportOpen || !supportThreadId) return;
    const refresh = async () => {
      const response = await fetch(`/api/support/${supportThreadId}`, { cache: "no-store" });
      if (response.ok) { const data = await response.json(); setSupportMessages(data.messages || []); }
    };
    const timer = window.setInterval(() => { void refresh(); }, 6000);
    return () => window.clearInterval(timer);
  }, [supportOpen, supportThreadId]);

  useEffect(() => {
    if (section !== "owner" || !selectedSupportThread) return;
    const refresh = async () => {
      const response = await fetch(`/api/support/${selectedSupportThread}`, { cache: "no-store" });
      if (response.ok) { const data = await response.json(); setSupportMessages(data.messages || []); }
    };
    const timer = window.setInterval(() => { void refresh(); }, 6000);
    return () => window.clearInterval(timer);
  }, [section, selectedSupportThread]);

  const currency = useMemo(() => country === "Беларусь" ? "BYN" : country === "Россия" ? "RUB" : country === "Украина" ? "UAH" : country === "Казахстан" ? "KZT" : "валюта по согласованию", [country]);
  const dashboardActivity = useMemo(() => [
    ...customerOrders.map((order:any)=>({id:`order-${order.id}`,kind:"order",title:order.track,detail:order.service,date:order.createdAt})),
    ...customerStreamSubmissions.map((submission:any)=>({id:`stream-${submission.id}`,kind:"stream",title:submission.title,detail:submission.artist,date:submission.createdAt})),
    ...(customerRewards?.ownerAwards||[]).map((award:any)=>({id:`award-${award.id}`,kind:"award",title:award.title,detail:award.rarity,date:award.grantedAt})),
    ...customerNotifications.map((notification:any)=>({id:`notification-${notification.id}`,kind:"notification",title:notification.title,detail:notification.body,date:notification.createdAt}))
  ].filter((item:any)=>item.date).sort((a:any,b:any)=>new Date(b.date).getTime()-new Date(a.date).getTime()),[customerOrders,customerStreamSubmissions,customerRewards,customerNotifications]);
  const dashboardAwards = useMemo(() => [
    ...(customerRewards?.ownerAwards||[]).map((award:any)=>({...award,source:"owner"})),
    ...(customerRewards?.achievements||[]).filter((award:any)=>award.claimed).map((award:any)=>({...award,source:"achievement"}))
  ],[customerRewards]);

  async function createDistributionRequest() {
    if (!customer) { setCustomerError("Заявка уже заполнена. Войди или создай аккаунт — после этого вернём тебя к форме отправки."); setReturnToDistribution(true); setSection("client"); return; }
    const d = distributionDraft;
    if (!d.releaseTitle.trim() || !d.artist.trim() || !d.genre.trim() || !d.releaseDate || !d.composer.trim()) {
      setNotice("Заполни название релиза, основного исполнителя, жанр, дату выхода и авторов музыки.");
      return;
    }
    const uploadTotal = uploadFiles.reduce((sum,file)=>sum+file.size,0);
    const allowedUpload = /\.(wav|mp3|flac|aiff?|zip|rar|7z|jpe?g|png|webp)$/i;
    if (uploadFiles.length > 10 || uploadTotal > 200*1024*1024 || uploadFiles.some(file=>file.size>200*1024*1024 || !allowedUpload.test(file.name))) {
      setNotice("Можно прикрепить до 10 файлов общим размером до 200 МБ: WAV, MP3, FLAC, AIFF, ZIP, JPG, PNG или WEBP.");
      return;
    }
    setNotice("Отправляем данные релиза…");
    const metadata = { ...d, platforms: d.platforms.split(",").map(x=>x.trim()).filter(Boolean) };
    try {
      const response = await fetch("/api/orders", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({name:customer.name,email:customer.email,country,service:"Дистрибуция",track:d.releaseTitle,brief:JSON.stringify(metadata,null,2)}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось отправить релиз.");
      if (uploadFiles.length) {
        const form = new FormData();
        form.append("uploadToken",data.order.uploadToken);
        uploadFiles.forEach(file=>form.append("files",file,file.name));
        const uploadResponse = await fetch("/api/orders/"+data.order.id+"/files",{method:"POST",body:form});
        const uploadData = await uploadResponse.json();
        if (!uploadResponse.ok) throw new Error("Заявка создана, но файлы не загружены: " + (uploadData.error || "ошибка загрузки") + ". Номер заявки: " + data.order.id.slice(0,8).toUpperCase());
      }
      setNotice("Заявка на дистрибуцию отправлена. Мы проверим метаданные и свяжемся с тобой по дальнейшим материалам.");
      setUploadFiles([]);
      await loadCustomerOrders();
      setSection("client");
    } catch(error) { setNotice(error instanceof Error ? error.message : "Не удалось отправить заявку."); }
  }

  async function createOrder() {
    if (!customer) { setNotice("Сначала создай аккаунт или войди в личный кабинет."); return; }
    if (!name.trim() || !email.trim() || !track.trim()) {
      setNotice("Заполни имя, контактный e-mail и название проекта.");
      return;
    }
    const uploadTotal = uploadFiles.reduce((sum, file) => sum + file.size, 0);
    const allowedUpload = /\.(wav|mp3|flac|aiff?|zip|rar|7z|jpe?g|png|webp)$/i;
    if (uploadFiles.length > 10 || uploadTotal > 200 * 1024 * 1024 || uploadFiles.some(file => file.size > 200 * 1024 * 1024 || !allowedUpload.test(file.name))) {
      setNotice("Можно загрузить до 10 файлов, не более 200 МБ суммарно. Поддерживаются WAV, MP3, FLAC, AIFF и архивы ZIP/RAR/7Z.");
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
      setUploadFiles([]); await loadCustomerOrders();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка отправки заказа."); }
  }


  useEffect(() => {
    if (section !== "home") return;
    const targets = document.querySelectorAll<HTMLElement>(
      ".section-head, .service-card, .sample-card, .steps > div, .cta, .distribution-intro, .distribution-details"
    );
    if (!("IntersectionObserver" in window)) {
      targets.forEach((element) => element.classList.add("motion-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("motion-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });
    targets.forEach((element) => {
      element.classList.add("motion-reveal");
      observer.observe(element);
    });
    return () => observer.disconnect();
  }, [section, serviceTab, samples.length]);

  return (
    <LocalizedCopy locale={locale}>
    <main>
      <header className={`topbar ${section === "client" ? "account-topbar" : ""}`}>
        {section === "client" && customer && <button className="account-menu-toggle" type="button" aria-label={clientMenuOpen ? t("closeMenu") : t("openMenu")} aria-expanded={clientMenuOpen} onClick={() => setClientMenuOpen(open => !open)}><AppIcon name={clientMenuOpen ? "close" : "menu"} /></button>}
        <a className="brand" href="#" onClick={() => setSection("home")}><span className="brand-mark">A.</span><span>ARTEMLINK <i>STUDIO</i></span></a>
        {section !== "client" && <nav aria-label="Основная навигация">
          <a href="#services">Услуги</a>
          <a href="#portfolio">Портфолио</a>
          <a href="#process">Как работаем</a>
          <a className="nav-stream-link" href="/stream">Попасть на прослушку</a>
        </nav>}
        <div className="top-actions">
          <label className="locale-switch" aria-label={t("language")}>
            <AppIcon name="globe" />
            <select id="locale-select" value={locale} onChange={e=>setLocale(e.target.value as Locale)} aria-label={t("language")}>
              {(Object.keys(LOCALE_LABELS) as Locale[]).map(code=><option value={code} key={code}>{LOCALE_LABELS[code]}</option>)}
            </select>
          </label>
          {section !== "client" && <button className="country-btn" onClick={() => setCountryOpen(!countryOpen)} aria-expanded={countryOpen}>{country}<ChevronDownIcon /></button>}
          {isDesktopApp && <button className="admin-link" onClick={() => { if (section === "owner") { setOwnerPreview(true); setSection("home"); } else { setOwnerPreview(false); setSection("owner"); } }}>{section === "owner" ? "Предпросмотр" : "Управление"}</button>}
          <button className="theme-footer theme-header" type="button" onClick={() => setTheme(current => current === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? t("themeDark") : t("themeLight")} aria-pressed={theme === 'dark'}><AppIcon name="palette" /></button>
          {customer&&<button className="notification-bell" type="button" aria-label={t('notifications')} aria-expanded={notificationOpen} onClick={()=>{setNotificationOpen(v=>!v);void loadCustomerNotifications();}}><AppIcon name="bell"/>{customerNotifications.filter(item=>!item.readAt).length>0&&<span>{customerNotifications.filter(item=>!item.readAt).length}</span>}</button>}
          {section !== "client" && <button className="account-link" onClick={() => setSection('client')}><UserIcon /><span>{t("account")}</span></button>}
        </div>
      </header>

      {countryOpen && <div className="country-menu">
        {(["Беларусь", "Россия", "Украина", "Казахстан", "Другая страна"] as Country[]).map(c => <button key={c} onClick={() => {setCountry(c); setCountryOpen(false);}}>{c}{c === "Другая страна" ? <ArrowIcon /> : null}</button>)}
        <small>Страна нужна для выбора валюты и подходящих условий договора.</small>
      </div>}

      {notificationOpen&&customer&&<aside className="notification-popover">
        <div className="notification-popover-head"><b>{t('notifications')}</b><button onClick={()=>setNotificationOpen(false)} aria-label="Close">×</button></div>
        {customerNotifications.length===0?<p className="muted">Новых уведомлений нет.</p>:customerNotifications.slice(0,6).map(item=><button className={`notification-popover-item ${item.readAt?'read':'unread'}`} key={item.id} onClick={()=>{markNotificationRead(item.id);if(item.url)setSection('client');}}><b>{item.title}</b><span>{item.body}</span></button>)}
        <button className="notification-popover-all" onClick={()=>{setNotificationOpen(false);setNotificationsExpanded(true);setSection('client');window.setTimeout(()=>document.getElementById('customer-notifications')?.scrollIntoView({behavior:'smooth',block:'start'}),0);}}>Все уведомления</button>
      </aside>}

      {section === "home" && <>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="dot"/> СВЕДЕНИЕ · МАСТЕРИНГ · МУЗЫКАЛЬНАЯ ДИСТРИБУЦИЯ</div>
            <h1>Сильный микс.<br/><span>Готовый релиз.</span></h1>
            <p className="lead">Доводим музыку до профессионального звучания и помогаем выпустить её на стриминговых площадках. Сведение, мастеринг и дистрибуция — в одной студии, с понятным процессом и вниманием к каждой детали.</p>
            <p className="hero-proof">7 ЛЕТ ПРАКТИКИ В ЗВУКОРЕЖИССУРЕ · СВЕДЕНИЕ · МАСТЕРИНГ · ДИСТРИБУЦИЯ</p>
            <div className="hero-buttons">
              <button className="primary-btn hero-primary" onClick={() => document.getElementById("services")?.scrollIntoView({behavior:"smooth"})}>
                <span className="button-glyph"><ServiceGlyph kind="mix" /></span>
                <span>Выбрать услугу</span>
              </button>
              <a className="text-link hero-listen" href="#portfolio">
                <span className="button-glyph"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/></svg></span>
                <span>Слушать примеры</span>
              </a>
              <a className="hero-stream-link" href="/stream"><span className="live-dot"/> Прямой эфир</a>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-disc-position"><div className="disc"><div className="disc-inner"><div className="disc-label">AL<br/><small>ARTEMLINK</small></div></div></div></div>
            <div className="art-caption"><span>INDEPENDENT SOUND</span><span>EST. 2026</span></div>
          </div>
        </section>

        <section className="section" id="services">
          <div className="section-head"><div><div className="eyebrow">УСЛУГИ СТУДИИ</div><h2>От первой записи<br/>до релиза.</h2></div><p>Сведение, мастеринг и подготовка релизов. Понятные условия, аккуратная работа и внимание к звучанию.</p></div>
          <div className="service-tabs" role="tablist" aria-label="Направления ARTEMLINK STUDIO">
            <button role="tab" aria-selected={serviceTab==="mixing"} className={serviceTab==="mixing"?"active":""} onClick={()=>setServiceTab("mixing")}>СВЕДЕНИЕ И МАСТЕРИНГ</button>
            <button role="tab" aria-selected={serviceTab==="distribution"} className={serviceTab==="distribution"?"active":""} onClick={()=>setServiceTab("distribution")}>ДИСТРИБУЦИЯ</button>
          </div>
          {serviceTab==="mixing" ? <div className="service-grid">
            <article className="service-card"><span className="number">01 / MIX</span><div className="service-icon"><ServiceGlyph kind="mix" /></div><h3>Сведение</h3><p>Собираем вокал и инструменты в цельное, объёмное звучание. Выстраиваем баланс, глубину и динамику с учётом жанра, референсов и характера твоей музыки.</p><a onClick={() => {setService("Сведение"); setSection("client");}}>Обсудить сведение <ArrowIcon /></a></article>
            <article className="service-card"><span className="number">02 / MASTER</span><div className="service-icon"><ServiceGlyph kind="master" /></div><h3>Мастеринг</h3><p>Доводим готовый микс до финального звучания: контролируем тональный баланс, динамику и громкость, готовим мастер-файлы для релиза и стриминговых площадок.</p><a onClick={() => {setService("Мастеринг"); setSection("client");}}>Посмотреть условия <ArrowIcon /></a></article>
            <article className="service-card service-cross-sell"><span className="number">03 / RELEASE</span><div className="service-icon"><ServiceGlyph kind="release" /></div><h3>От мастера до релиза</h3><p>Помогаем подготовить релиз к отправке: проверяем аудио, собираем метаданные и сопровождаем подготовку к публикации на цифровых площадках.</p><a onClick={() => {setService("Комплексный релиз"); setSection("client");}}>Собрать полный релиз <ArrowIcon /></a></article>
          </div> : <div className="distribution-layout">
            <div className="distribution-intro"><span className="number">01 / DISTRIBUTION</span><h3>Выпусти музыку<br/>на стриминговые площадки.</h3><p>Помогаем подготовить всё необходимое для выпуска: аудио, обложку и данные релиза. Разберём требования выбранного дистрибьютора и подготовим материалы к подаче.</p><button className="primary-btn" onClick={()=>setSection("distribution")}>Оформить дистрибуцию <ArrowIcon /></button></div>
            <div className="distribution-details"><div><b>01 · ПОДГОТОВКА</b><p>Проверка финального аудио, обложки, названия релиза, артистов, авторов и других метаданных.</p></div><div><b>02 · ПРОВЕРКА ПРАВ</b><p>Уточнение прав на композицию, исполнение, семплы и визуальные материалы до подачи.</p></div><div><b>03 · ПОДАЧА РЕЛИЗА</b><p>Подготовка данных и сопровождение отправки через согласованный канал дистрибуции.</p></div><div><b>04 · КОНТРОЛЬ</b><p>Проверка статуса и помощь с исправлениями, если площадка или дистрибьютор вернули материалы.</p></div><p className="distribution-note">Важно: сроки, список площадок, условия выплат и доступность отдельных функций определяются выбранным дистрибьютором. Мы не обещаем гарантированные прослушивания или попадание в редакционные плейлисты.</p><button className="outline-btn" onClick={()=>setSection("distribution")}>Заполнить данные релиза <ArrowIcon /></button></div>
          </div>}
        </section>

        <section className="portfolio section" id="portfolio">
          <div className="section-head"><div><div className="eyebrow">ЗВУЧАНИЕ В ДЕТАЛЯХ</div><h2>Сравни исходник и результат.</h2></div><p>Здесь собраны фрагменты реальных работ. Сравни исходную запись и обработанную версию — без громких обещаний, просто послушай результат.</p></div>
          <div className="sample-grid">{samples.map((s, i) => <article className="sample-card" key={s.id}><div className="sample-top"><span>{String(i+1).padStart(2,"0")}</span><span>{s.genre}</span></div><div className="wave">{Array.from({length:46}, (_,n)=><i key={n} style={{height:`${12 + ((n*17+i*13)%55)}%`}}/>)}</div><h3>{s.title}</h3><p>{s.artist}</p>{s.description&&<p>{s.description}</p>}<div className="sample-audio">{s.hasOriginal&&<label>ORIGINAL<audio controls preload="none" src={`/api/portfolio/${s.id}/file?kind=original`}/></label>}{s.hasMixed&&<label>MIXED<audio controls preload="none" src={`/api/portfolio/${s.id}/file?kind=mixed`}/></label>}</div></article>)}</div>{samples.length===0&&<p className="muted">Здесь появятся аудиопримеры. Пока можно написать нам и обсудить задачу без обязательств.</p>}
        </section>

        <section className="process section" id="process"><div className="eyebrow">ПРОСТОЙ ПРОЦЕСС</div><h2>Понятный процесс.<br/>Без лишних шагов.</h2><div className="steps"><div><b>01</b><h3>Расскажи о треке</h3><p>Коротко опиши трек и желаемое звучание. Референсы можно приложить, но это необязательно.</p></div><div><b>02</b><h3>Утверди условия</h3><p>До начала работы согласуем объём, стоимость, сроки и количество правок.</p></div><div><b>03</b><h3>Обсуждай процесс</h3><p>Получай промежуточные версии и обсуждай правки в чате проекта.</p></div><div><b>04</b><h3>Забери мастер</h3><p>Скачай готовые файлы. История версий и переписка останутся в личном кабинете.</p></div></div></section>

        <section className="cta">
          <div>
            <div className="eyebrow">ТВОЙ СЛЕДУЮЩИЙ РЕЛИЗ</div>
            <h2>Давай сделаем<br/>его звучание сильнее.</h2>
          </div>
          <div className="cta-actions">
            <button className="primary-btn" onClick={() => setSection("client")}>Обсудить проект <ArrowIcon /></button>
            <a className="cta-text-link" href="/stream">Попасть на прослушку</a>
          </div>
        </section>
        <section className="home-live-section section"><div className="section-head"><div><div className="eyebrow">ARTEMLINK / LIVE</div><h2>Смотри эфир ARTEMLINK.</h2></div><span className="live-indicator"><i className="live-dot"/> КАНАЛ TWITCH</span></div><div className="home-live-player"><iframe src={`https://player.twitch.tv/?channel=${TWITCH_CHANNEL}&parent=${encodeURIComponent(embedParent)}&muted=true`} allowFullScreen title="ARTEMLINK live Twitch"/></div><a className="home-live-float" href="/stream">Отправить трек на прослушку <ArrowIcon/></a></section>
        <section className="home-rating-section section"><div className="section-head"><div><div className="eyebrow">LIVE COMMUNITY</div><h2>Артисты и слушатели.</h2></div><div className="home-rating-actions"><div className="stream-rating-tabs"><button className={streamLeaderboardMode==='artists'?'active':''} onClick={()=>setStreamLeaderboardMode('artists')}>{t('artists')}</button><button className={streamLeaderboardMode==='listeners'?'active':''} onClick={()=>setStreamLeaderboardMode('listeners')}>{t('listeners')}</button></div><div className="leaderboard-period-tabs"><button className={leaderboardPeriod==='season'?'active':''} onClick={()=>setLeaderboardPeriod('season')}>{t('season')}</button><button className={leaderboardPeriod==='all'?'active':''} onClick={()=>setLeaderboardPeriod('all')}>{t('allTime')}</button></div></div></div><div className="leaderboard-podium">{communityLeaderboard.slice(0,3).map((person:any,i:number)=><button className={`podium-card podium-${i+1}`} key={person.id} onClick={()=>openPublicProfile(person.id)}>{i===0&&<span className="podium-crown">♛</span>}<span className="podium-rank">{i+1}</span>{person.avatarUrl?<img className="podium-avatar" src={person.avatarUrl} alt={person.name}/>:<span className="podium-avatar fallback">{person.name?.slice(0,1)}</span>}<b>{person.name}</b><strong>{person.activityTier||'Слушатель'}</strong><small>{streamLeaderboardMode==='artists'?`${person.points||0} SP · ${person.submitted||0} треков`:`${person.points||0} SP · ${person.ratings||0} оценок`}</small></button>)}</div><div className="leaderboard-rows">{communityLeaderboard.slice(3,10).map((person:any,i:number)=><button className="leaderboard-row" key={person.id} onClick={()=>openPublicProfile(person.id)}><span>{String(i+4).padStart(2,'0')}</span>{person.avatarUrl?<img src={person.avatarUrl} alt={person.name}/>:<i>{person.name?.slice(0,1)}</i>}<b>{person.name}</b><strong>{person.activityTier||'Слушатель'}</strong><small>{streamLeaderboardMode==='artists'?`${person.submitted||0} треков`:`${person.points||0} SP`}</small></button>)}</div></section>
      </>}


      {section === "stream" && <section className="workspace stream-page"><button className="back" onClick={()=>{setSection("home");setNotice("");}}><ArrowIcon direction="left"/> На главную</button><div className="eyebrow">ARTEMLINK STUDIO / LIVE LISTENING</div><h1 className="workspace-title">Отправь трек.<br/>Услышь честный разбор.</h1><p className="distribution-page-lead">Загрузи музыку — трек сразу попадёт в очередь. Смотри эфир, общайся в чате и оценивай других артистов.</p>
        {(()=>{const now:any=streamQueue.find((x:any)=>x.status==='В эфире');return <section className="now-playing" aria-live="polite"><div className={now?'now-disc on':'now-disc'}/><div className="now-info"><span className="eyebrow">СЕЙЧАС ИГРАЕТ</span><b>{now?now.track:'Ждём следующий трек'}</b><small>{now?now.artist:'Отправь свой трек на прослушку'}</small></div>{now?.audioFileId&&<audio key={now.audioFileId} controls src={`/api/stream/audio/${now.audioFileId}`}/>}</section>})()}
        <div className="stream-live-grid">
          <div className="stream-main-column">
            <div className="stream-player-shell"><div className="stream-player-head"><span>ARTEMLINK / LIVE</span><b><i className="live-dot"/> ПРЯМОЙ ЭФИР</b></div><div className="stream-player-frame"><iframe src={`https://player.twitch.tv/?channel=${TWITCH_CHANNEL}&parent=${encodeURIComponent(embedParent)}&muted=true`} allowFullScreen title="Трансляция ARTEMLINK на Twitch"/></div></div>
            <button className="stream-jump-button" onClick={()=>document.getElementById('stream-form')?.scrollIntoView({behavior:'smooth',block:'start'})}>Отправить трек на прослушку <ArrowIcon direction="down"/></button>
          </div>
          <section className="stream-chat-panel"><div className="orders-title"><div><span className="eyebrow">LIVE CHAT</span><h2>Чат эфира</h2></div><span className="online-indicator">LIVE</span></div><div className="stream-chat-log">{streamChatMessages.slice(-30).map((m:any)=><article className="stream-chat-message" key={m.id}>{m.avatarUrl?<img className="stream-chat-avatar" src={m.avatarUrl} alt=""/>:<span className="stream-chat-avatar fallback">{m.name?.slice(0,1)?.toUpperCase()||'У'}</span>}<b>{m.name}<span className="community-tier">{m.activityTier||'Слушатель'}</span></b>          <p>{m.body}</p></article>)}</div><div className="stream-chat-compose"><input value={streamChatDraft} maxLength={500} onChange={e=>setStreamChatDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')sendStreamChat();}} placeholder={customer?'Напиши сообщение…':'Войди, чтобы участвовать в чате'}/><button className="primary-btn" onClick={sendStreamChat} disabled={!streamChatDraft.trim()}>Отправить</button></div></section>
          <aside className="stream-community-panel">
            <div className="stream-community-head"><div><span className="eyebrow">LIVE COMMUNITY</span><h2>Рейтинг</h2></div></div>
            <div className="stream-rating-tabs"><button className={streamLeaderboardMode==='artists'?'active':''} onClick={()=>setStreamLeaderboardMode('artists')}>Артисты</button><button className={streamLeaderboardMode==='listeners'?'active':''} onClick={()=>setStreamLeaderboardMode('listeners')}>Слушатели</button></div>
            <div className="stream-community-list">{communityLeaderboard.slice(0,10).map((person:any,index:number)=><article className="stream-community-row" key={person.id}><span className="community-rank">{String(index+1).padStart(2,'0')}</span><div className="community-person">{person.avatarUrl&&<img className="community-avatar" src={person.avatarUrl} alt=""/>}<b>{person.name}</b><span className="community-tier">{person.activityTier||'Слушатель'}</span><small>{streamLeaderboardMode==='artists'?person.submitted+' треков · оценки '+(person.communityRatings||0): (person.points||0)+' SP · '+(person.ratings||0)+' оценок'}</small></div></article>)}</div>
            {!communityLeaderboard.length&&<p className="muted">Рейтинг появится после первых прослушек и оценок.</p>}
          </aside>
        </div>
<div className="stream-form" id="stream-form"><div className="stream-form-main"><span className="number">01 / ТВОЙ ТРЕК</span><h2>Отправь трек на прослушку</h2><label>Название трека *<input maxLength={120} value={streamDraft.title} onChange={e=>setStreamDraft(v=>({...v,title:e.target.value}))} placeholder="Как называется трек?"/></label><label>Исполнитель / псевдоним *<input maxLength={120} value={streamDraft.artist} onChange={e=>setStreamDraft(v=>({...v,artist:e.target.value}))} placeholder="Твоё имя или название проекта"/></label><label>Жанр<input maxLength={80} value={streamDraft.genre} onChange={e=>setStreamDraft(v=>({...v,genre:e.target.value}))} placeholder="Например, Hip-Hop / Trap"/></label><label>Ссылка на профиль или соцсеть <span className="optional-label">необязательно</span><input maxLength={300} value={streamDraft.link} onChange={e=>setStreamDraft(v=>({...v,link:e.target.value}))} placeholder="https://…"/></label><label>Что именно хочешь услышать от звукорежиссёра? <span className="optional-label">необязательно</span><textarea rows={4} maxLength={1000} value={streamDraft.comment} onChange={e=>setStreamDraft(v=>({...v,comment:e.target.value}))} placeholder="Например: интересует баланс вокала, низ и общая громкость."/></label><div className="stream-upload"><label htmlFor="stream-audio">Аудиофайл * <span>WAV, MP3, FLAC или AIFF · до 100 МБ</span></label><input id="stream-audio" type="file" accept=".wav,.mp3,.flac,.aiff,.aif,audio/wav,audio/mpeg,audio/flac,audio/aiff" onChange={e=>setStreamFile(e.target.files?.[0]||null)}/>{streamFile&&<div className="stream-file-chip">{streamFile.name} · {(streamFile.size/1024/1024).toFixed(1)} МБ <button type="button" onClick={()=>setStreamFile(null)}>Убрать</button></div>}</div><label className="stream-consent"><input type="checkbox" checked={streamConsent} onChange={e=>setStreamConsent(e.target.checked)}/><span>Я подтверждаю, что имею право отправить этот трек и разрешаю его публичное воспроизведение и обсуждение в эфире ARTEMLINK.</span></label><div className="stream-submit-actions"><button className="primary-btn" disabled={streamBusy||!streamConsent||!streamFile||!streamDraft.title.trim()||!streamDraft.artist.trim()} onClick={()=>submitStreamTrack(false)}>{streamBusy?'Отправляем…':'Отправить трек'} <ArrowIcon/></button><button className="stream-priority-btn" onClick={()=>submitStreamTrack(true)}>Отправить вне очереди · 300 ₽ <ArrowIcon/></button></div>{notice&&<p className="notice">{notice}</p>}</div><aside className="stream-form-aside"><div className="stream-aside-mark">LIVE</div><h3>Как это работает</h3><ol><li><b>Отправляешь трек</b><span>Заполняешь короткую форму и прикрепляешь аудио.</span></li><li><b>Попадает в очередь</b><span>Трек сразу появляется в очереди.</span></li><li><b>Получаешь разбор</b><span>Слушаем музыку и обсуждаем звук в прямом эфире.</span></li></ol><p>Отправка заявки не гарантирует попадание в ближайший эфир. Очерёдность и формат прослушки определяются ведущим.</p></aside></div><div className="stream-bottom-links"><a className="stream-platform twitch" href={TWITCH_URL} target="_blank" rel="noreferrer">▣ Twitch · прямой эфир ↗</a>{STREAM_LINKS.map(link=><a key={link.href} className={`stream-platform ${link.className}`} href={link.href} target="_blank" rel="noreferrer"><span className="platform-mark">{link.mark}</span> {link.label} ↗</a>)}</div></section>}
      {streamVoteTrack&&<div className="stream-vote-backdrop"><section className="stream-vote-modal"><span className="eyebrow">ТВОЯ ОЦЕНКА ВАЖНА</span><button className="stream-vote-close" onClick={()=>{setDismissedStreamVotes(v=>[...v,streamVoteTrack.id]);setStreamVoteTrack(null);}} aria-label="Закрыть">×</button><h2>Как тебе этот трек?</h2><p>{streamVoteTrack.artist} · {streamVoteTrack.track}</p><div className="stream-vote-host">Оценка ARTEMLINK: <b>{streamVoteTrack.hostScore}/10</b></div><div className="stream-vote-score">{STREAM_RATING_LABELS.map((label,index)=><button key={label} title={`${index+1} из 5`} className={streamVoteScore===index+1?'active':''} onClick={()=>setStreamVoteScore(index+1)}><span>{label}</span><small>{index+1}/5</small></button>)}</div><button className="primary-btn" onClick={submitStreamVote}>Отправить оценку · +1 SP</button></section></div>}
      {section === "distribution" && <section className="workspace distribution-page">
        <button className="back" onClick={()=>{setSection("home");setNotice("");}}><ArrowIcon direction="left"/> На главную</button>
        <div className="eyebrow">ARTEMLINK STUDIO / DIGITAL DISTRIBUTION</div>
        <h1 className="workspace-title">Подготовим твой релиз<br/>к выходу на площадках.</h1>
        <p className="distribution-page-lead">Заполни информацию о релизе. Мы проверим метаданные, уточним недостающие материалы и свяжемся с тобой перед отправкой.</p>
        {!customer && <div className="notice">Для отправки заявки нужен аккаунт. <button className="text-link" onClick={()=>setSection("client")}>Войти или зарегистрироваться <ArrowIcon/></button></div>}
        <div className="distribution-form">
          <div className="distribution-form-section"><span className="number">01 / РЕЛИЗ</span><h2>Основная информация</h2>
            <label>Название релиза *<input value={distributionDraft.releaseTitle} onChange={e=>setDistributionDraft(v=>({...v,releaseTitle:e.target.value}))} placeholder="Название трека или альбома"/></label>
            <label>Тип релиза *<select value={distributionDraft.releaseType} onChange={e=>setDistributionDraft(v=>({...v,releaseType:e.target.value}))}>{["Single","EP","Album","Compilation"].map(x=><option key={x}>{x}</option>)}</select></label>
            <label>Основной исполнитель *<input value={distributionDraft.artist} onChange={e=>setDistributionDraft(v=>({...v,artist:e.target.value}))} placeholder="Имя артиста / название проекта"/></label>
            <label>Приглашённые исполнители<input value={distributionDraft.featuredArtists} onChange={e=>setDistributionDraft(v=>({...v,featuredArtists:e.target.value}))} placeholder="Через запятую, если есть"/></label>
            <label>Основной жанр *<input value={distributionDraft.genre} onChange={e=>setDistributionDraft(v=>({...v,genre:e.target.value}))} placeholder="Например, Hip-Hop / Rap"/></label>
            <label>Дополнительный жанр<input value={distributionDraft.subgenre} onChange={e=>setDistributionDraft(v=>({...v,subgenre:e.target.value}))} placeholder="Необязательно"/></label>
            <label>Язык релиза<select value={distributionDraft.language} onChange={e=>setDistributionDraft(v=>({...v,language:e.target.value}))}>{["Русский","Английский","Белорусский","Украинский","Инструментальный","Другой"].map(x=><option key={x}>{x}</option>)}</select></label>
            <label>Желаемая дата выхода *<input type="date" min={new Date().toISOString().slice(0,10)} value={distributionDraft.releaseDate} onChange={e=>setDistributionDraft(v=>({...v,releaseDate:e.target.value}))}/></label>
          </div>
          <div className="distribution-form-section"><span className="number">02 / ПРАВА И АВТОРСТВО</span><h2>Авторы и правообладатели</h2>
            <label>Композитор / автор музыки *<input value={distributionDraft.composer} onChange={e=>setDistributionDraft(v=>({...v,composer:e.target.value}))} placeholder="ФИО или творческий псевдоним"/></label>
            <label>Автор текста<input value={distributionDraft.lyricist} onChange={e=>setDistributionDraft(v=>({...v,lyricist:e.target.value}))} placeholder="Если есть текст"/></label>
            <label>Лейбл<input value={distributionDraft.label} onChange={e=>setDistributionDraft(v=>({...v,label:e.target.value}))} placeholder="Самостоятельный релиз / название лейбла"/></label>
            <label>℗ Год и владелец мастер-записи<input value={distributionDraft.copyrightP} onChange={e=>setDistributionDraft(v=>({...v,copyrightP:e.target.value}))} placeholder="2026 Имя правообладателя"/></label>
            <label>© Год и владелец авторских прав<input value={distributionDraft.copyrightC} onChange={e=>setDistributionDraft(v=>({...v,copyrightC:e.target.value}))} placeholder="2026 Имя автора"/></label>
            <label>Есть ли ненормативная лексика?<select value={distributionDraft.explicit} onChange={e=>setDistributionDraft(v=>({...v,explicit:e.target.value}))}><option>Нет</option><option>Да</option><option>Есть версии clean и explicit</option></select></label>
            <label>UPC / EAN (если уже есть)<input value={distributionDraft.upc} onChange={e=>setDistributionDraft(v=>({...v,upc:e.target.value}))} placeholder="Штрихкод релиза — необязательно"/></label>
            <label>ISRC (если уже есть)<input value={distributionDraft.isrc} onChange={e=>setDistributionDraft(v=>({...v,isrc:e.target.value}))} placeholder="Код записи — необязательно"/></label>
            <label>Территория распространения<select value={distributionDraft.territory} onChange={e=>setDistributionDraft(v=>({...v,territory:e.target.value}))}><option>Весь мир</option><option>Выбранные страны — обсудим отдельно</option></select></label>
          </div>
          <div className="distribution-form-section"><span className="number">03 / ПЛОЩАДКИ И МАТЕРИАЛЫ</span><h2>Где должна появиться музыка</h2>
            <label>Трек-лист и данные по каждому треку<textarea rows={5} value={distributionDraft.trackList} onChange={e=>setDistributionDraft(v=>({...v,trackList:e.target.value}))} placeholder={"Для EP и альбома — каждый трек с новой строки: название / исполнитель / авторы / ISRC / explicit"} /></label>
            <label>Площадки через запятую<input value={distributionDraft.platforms} onChange={e=>setDistributionDraft(v=>({...v,platforms:e.target.value}))} placeholder="Spotify, Apple Music, YouTube Music…"/></label>
            <label>Аудиофайл и обложка<input type="file" multiple accept=".wav,.mp3,.flac,.aiff,.aif,.zip,.rar,.7z,.jpg,.jpeg,.png,.webp" onChange={e=>setUploadFiles(Array.from(e.target.files||[]))}/><small>Прикрепи мастер и квадратную обложку. До 10 файлов, общий размер — до 200 МБ.</small></label>
            <label>Ссылка на профиль артиста или обложку (необязательно)<input type="url" value={distributionDraft.coverUrl} onChange={e=>setDistributionDraft(v=>({...v,coverUrl:e.target.value}))} placeholder="https://…"/></label>
            <label>Дополнительная информация<textarea rows={4} value={distributionDraft.notes} onChange={e=>setDistributionDraft(v=>({...v,notes:e.target.value}))} placeholder="Ссылки на профили артиста, пожелания, особенности релиза…"/></label>
            <p className="muted">После отправки заявки мы запросим мастер-файл и обложку в нужном формате, проверим требования площадок и уточним финальные данные. Не отправляй чужие материалы без разрешения правообладателей.</p>
            <button className="primary-btn" onClick={createDistributionRequest}>Отправить релиз на проверку <ArrowIcon/></button>
            {notice && <p className="notice">{notice}</p>}
          </div>
        </div>
      </section>}
      {section === "client" && <section className={`workspace ${customer ? "account-workspace" : ""} ${accountDetail ? `account-detail-open account-detail-${accountDetail}` : ""}`}>
        <button className="back" onClick={() => {setSection("home");setNotice("");}}><ArrowIcon direction="left" /> На главную</button>
        {customer&&accountDetail&&<button className="account-detail-back" type="button" onClick={()=>setAccountDetail(null)}><ArrowIcon direction="left" /> К обзору кабинета</button>}
        {customer&&accountDetail==="appearance"&&<section className="account-settings-detail"><span className="eyebrow">ОФОРМЛЕНИЕ</span><h2>Тема кабинета</h2><p className="muted">Выбери внешний вид личного кабинета.</p><div className="account-theme-options"><button type="button" className={theme==="dark"?"active":""} onClick={()=>setTheme("dark")}>Тёмная</button><button type="button" className={theme==="light"?"active":""} onClick={()=>setTheme("light")}>Светлая</button></div></section>}
        {customer&&accountDetail==="language"&&<section className="account-settings-detail"><span className="eyebrow">ЯЗЫК</span><h2>Язык интерфейса</h2><p className="muted">Выбранный язык сохраняется для всех страниц.</p><label>Язык<select value={locale} onChange={e=>setLocale(e.target.value as Locale)}>{(Object.keys(LOCALE_LABELS) as Locale[]).map(code=><option value={code} key={code}>{LOCALE_LABELS[code]}</option>)}</select></label></section>}
        {customer&&accountDetail==="privacy"&&<section className="account-settings-detail account-privacy-detail"><span className="eyebrow">ДАННЫЕ И ПРИВАТНОСТЬ</span><h2>Ваши данные</h2><p className="muted">Профильные данные и переписка доступны только вашему аккаунту. Администратор видит статус активности, но не пароли и содержание личных сообщений.</p><button type="button" className="outline-btn" onClick={()=>setAccountDetail("security")}>Изменить пароль и почту</button></section>}
        {!customer&&<><div className="eyebrow">ЛИЧНЫЙ КАБИНЕТ / ПРОЕКТЫ</div><h1 className="workspace-title">Личный кабинет</h1></>}
        {customer&&<>
          {clientMenuOpen&&<button className="account-menu-backdrop" type="button" aria-label={t("closeMenu")} onClick={()=>setClientMenuOpen(false)}/>}
          <aside className={`account-sidebar ${clientMenuOpen?"is-open":""}`} aria-label={t("accountHome")}>
            <div className="account-sidebar-title"><span>ARTEMLINK</span><small>STUDIO</small></div>
            <nav>{ACCOUNT_NAV_GROUPS.map((group,index)=><div className="account-nav-group" key={index}>{group.map(item=><button type="button" key={item.target} className={activeAccountTarget===item.target?"active":""} onClick={()=>navigateAccount(item.target)}><AppIcon name={item.icon}/><span>{t(item.key)}</span>{item.target==="notifications"&&customerNotifications.filter((notification:any)=>!notification.readAt).length>0&&<i>{customerNotifications.filter((notification:any)=>!notification.readAt).length}</i>}</button>)}</div>)}</nav>
            <button type="button" className="account-signout" onClick={()=>navigateAccount("logout")}><AppIcon name="logout"/><span>{t("signOut")}</span></button>
          </aside>
          <nav className="account-bottom-nav" aria-label={t("accountHome")}>
            {[{target:"profile",icon:"home",key:"myProfile"},{target:"orders",icon:"orders",key:"myOrders"},{target:"stream",icon:"headphones",key:"streamListening"},{target:"awards",icon:"trophy",key:"awards"},{target:"settings",icon:"settings",key:"settings"}].map(item=><button type="button" key={item.target} aria-label={t(item.key)} className={activeAccountTarget===item.target?"active":""} onClick={()=>navigateAccount(item.target)}><AppIcon name={item.icon as AppIconName}/><span>{t(item.key)}</span></button>)}
          </nav>
          <section className="account-dashboard" id="account-dashboard" aria-labelledby="account-dashboard-title">
            <div className="account-profile-hero">
              <div className="account-profile-identity">
                <div className="account-avatar">{customer.avatarUrl?<img src={customer.avatarUrl} alt=""/>:<span>{customer.name.trim().slice(0,1).toUpperCase()}</span>}</div>
                <div className="account-profile-copy"><span className="account-kicker">{t("myProfile")}</span><h2 id="account-dashboard-title">{customer.name}</h2><p>{customer.email}</p><p className="account-profile-bio">{customer.bio?.trim()||t("noDescription")}</p></div>
              </div>
              <div className="account-stat-grid">
                <div><strong>{customerDashboardBusy?"…":customerOrders.length}</strong><span>{t("orderCount")}</span></div>
                <div><strong>{customerDashboardBusy?"…":`${customerRewards?.balance??0} SP`}</strong><span>{t("pointsBalance")}</span></div>
                <div><strong>{customerDashboardBusy?"…":dashboardAwards.length}</strong><span>{t("achievementsCount")}</span></div>
              </div>
              <div className="account-vinyl" aria-hidden="true"><div/></div>
              <button type="button" className="account-edit-profile" onClick={()=>{setAccountTab("profile");document.getElementById("customer-profile-editor")?.scrollIntoView({behavior:"smooth",block:"start"});}}>{t("profile")} <AppIcon name="chevron"/></button>
            </div>
            {customerDashboardError&&<div className="account-load-error" role="alert"><span>{customerDashboardError}</span><button type="button" onClick={()=>void loadClientDashboard()}>{t("retry")}</button></div>}
            {customerDashboardBusy&&<p className="account-loading" role="status">{t("loading")}</p>}
            <div className="account-dashboard-grid">
              <section className="account-card account-rewards-card">
                <div className="account-card-head"><h2>{t("myRewards")}</h2><button type="button" onClick={()=>navigateAccount("awards")}>{t("allAwards")} <AppIcon name="chevron"/></button></div>
                <div className="account-award-row">{dashboardAwards.slice(0,6).map((award:any)=><span className={`account-award rarity-${award.rarity||"common"}`} title={award.title} key={`${award.source}-${award.id}`}>{award.source==="achievement"?<img src={`/rewards/achievements/${award.id}.svg`} alt={award.title}/>:<AppIcon name={rewardIconName(award.icon)}/>}</span>)}{dashboardAwards.length===0&&<p className="account-empty">{customerDashboardBusy?t("loading"):t("emptyAwards")}</p>}</div>
                <div className="account-next-reward">
                  <span className="account-reward-emblem"><AppIcon name="crown"/></span>
                  <div className="account-next-copy"><strong>{customerRewards?.nextPurchaseTier?.name||customerRewards?.purchaseTier?.name||t("awards")}</strong><small>{customerRewards?.nextPurchaseTier?t("nextCustomerRank"):t("highestCustomerRank")}</small></div>
                  <AppIcon name="chevron"/>
                </div>
                <div className="account-progress-label"><span>{t("progressTo")} {customerRewards?.nextPurchaseTier?.name||""}</span><b>{customerRewards?.purchases??0}{customerRewards?.nextPurchaseTier?` / ${customerRewards.nextPurchaseTier.count}`:""}</b></div>
                <div className="account-progress-track" role="progressbar" aria-label={t("progressTo")} aria-valuenow={customerRewards?.purchaseProgress??0} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${customerRewards?.purchaseProgress??0}%`}}/></div>
              </section>
              <section className="account-card account-orders-card">
                <div className="account-card-head"><h2>{t("recentOrders")}</h2><button type="button" onClick={()=>navigateAccount("orders")}>{t("allOrders")} <AppIcon name="chevron"/></button></div>
                {customerOrders.length===0?<p className="account-empty">{customerDashboardBusy?t("loading"):t("emptyOrders")}</p>:customerOrders.slice(0,3).map((order:any)=><article className="account-order-row" key={order.id}><span className="account-order-icon"><AppIcon name={order.service==="Дистрибуция"?"distribution":"music"}/></span><div><strong>{order.service}</strong><small>{order.track} · #{order.id.slice(0,8).toUpperCase()} · {new Date(order.createdAt).toLocaleDateString(locale)}</small></div><span className={`account-status ${order.status==="Завершён"?"complete":order.status==="В работе"?"working":"pending"}`}>{order.status}</span></article>)}
              </section>
              <section className="account-card account-activity-card">
                <div className="account-card-head"><h2>{t("recentActivity")}</h2><button type="button" onClick={()=>setActivityExpanded(value=>!value)}>{activityExpanded?t("showLess"):t("allEvents")} <AppIcon name="chevron"/></button></div>
                {dashboardActivity.length===0?<p className="account-empty">{customerDashboardBusy?t("loading"):t("emptyActivity")}</p>:dashboardActivity.slice(0,activityExpanded?undefined:3).map((item:any)=><article className="account-activity-row" key={item.id}><span className="account-activity-icon"><AppIcon name={item.kind==="order"?"orders":item.kind==="stream"?"headphones":item.kind==="award"?"trophy":"bell"}/></span><div><strong>{item.title}</strong><small>{item.detail}</small></div><time dateTime={item.date}>{new Date(item.date).toLocaleDateString(locale)}</time></article>)}
              </section>
              <button type="button" className="account-support-banner" onClick={()=>navigateAccount("support")}><span className="account-support-icon"><AppIcon name="headphones"/></span><span><strong>{t("supportBannerTitle")}</strong><small>{t("supportBannerText")}</small></span><AppIcon name="heart"/></button>
            </div>
          </section>
        </>}
        {!customer ? <div className="customer-auth-card">{customerResetToken ? <><div className="eyebrow">ВОССТАНОВЛЕНИЕ ДОСТУПА</div><h2>НОВЫЙ ПАРОЛЬ.</h2><label>НОВЫЙ ПАРОЛЬ<input type="password" autoComplete="new-password" value={customerResetPassword} onChange={e=>setCustomerResetPassword(e.target.value)} placeholder="Не менее 12 символов"/></label><label>ПОВТОРИ ПАРОЛЬ<input type="password" autoComplete="new-password" value={customerResetConfirm} onChange={e=>setCustomerResetConfirm(e.target.value)} placeholder="Повтори новый пароль"/></label><button className="primary-btn" onClick={completeCustomerPasswordReset}>Сохранить новый пароль <ArrowIcon /></button>{customerResetNotice&&<p className="notice">{customerResetNotice}</p>}</> : customerForgotMode ? <><div className="eyebrow">ВОССТАНОВЛЕНИЕ ДОСТУПА</div><h2>ЗАБЫЛИ ПАРОЛЬ?</h2><p className="muted">Укажи e-mail, на который зарегистрирован аккаунт. Запрос увидит администратор и подготовит ссылку для восстановления.</p><label>EMAIL<input type="email" value={customerEmail} onChange={e=>setCustomerEmail(e.target.value)} placeholder="name@example.com"/></label><button className="primary-btn" onClick={requestCustomerPasswordReset}>Отправить запрос <ArrowIcon /></button><button className="outline-btn" onClick={()=>{setCustomerForgotMode(false);setCustomerResetNotice("");}}>Назад ко входу</button>{customerResetNotice&&<p className="notice">{customerResetNotice}</p>}</> : <><div className="auth-switch"><button className={customerMode==="register"?"active":""} onClick={()=>setCustomerMode("register")}>Регистрация</button><button className={customerMode==="login"?"active":""} onClick={()=>setCustomerMode("login")}>Вход</button></div>{customerMode==="register"&&<><div className="signup-gift"><span className="signup-gift-icon">✦</span><div><b>Первая дистрибуция — за наш счёт</b><p>Создай аккаунт и получи один бесплатный выпуск релиза. Подарок закрепится за профилем и будет ждать в личном кабинете.</p></div></div><label>ТВОЁ ИМЯ<input value={customerName} onChange={e=>setCustomerName(e.target.value)} placeholder="Как к тебе обращаться"/></label></>}<label>EMAIL<input type="email" value={customerEmail} onChange={e=>setCustomerEmail(e.target.value)} placeholder="name@example.com"/></label><label>ПАРОЛЬ<input type="password" value={customerPassword} onChange={e=>setCustomerPassword(e.target.value)} placeholder="Не менее 10 символов" onKeyDown={e=>{if(e.key==="Enter")customerAuth();}}/></label><button className="primary-btn" disabled={customerBusy} onClick={customerAuth}>{customerBusy?"Подождите…":customerMode==="register"?<>Создать аккаунт <ArrowIcon /></>:<>Войти <ArrowIcon /></>}</button>{customerMode==="login"&&<button className="text-link" onClick={()=>{setCustomerForgotMode(true);setCustomerResetNotice("");}}>Забыли пароль?</button>}{customerError&&<p className="notice">{customerError}</p>}<small>Создай аккаунт, чтобы отправить заявку и вести проект: файлы, версии и переписка будут в одном месте.</small></>}</div> : <>
          <div className="account-tabs" role="tablist">
            <button className={accountTab==='profile'?'active':''} onClick={()=>setAccountTab('profile')}>{t('profile')}</button>
            <button className={accountTab==='security'?'active':''} onClick={()=>setAccountTab('security')}>{t('security')}</button>
            <button className={accountTab==='messages'?'active':''} onClick={()=>{setAccountTab('messages');void loadDirectConversations();}}>{t('messages')}</button>
          </div>
          {accountTab==='profile'&&<>
          <div className="customer-profile-card" id="customer-profile-editor"><div className="customer-avatar">{customer.avatarUrl?<img src={customer.avatarUrl} alt="Аватар профиля"/>:<span>{customer.name.trim().slice(0,1).toUpperCase()}</span>}</div><div className="customer-profile-fields"><div><b>{customer.name}</b><small>{customer.email}</small></div><label>Имя в профиле<input value={profileName} maxLength={60} onChange={e=>setProfileName(e.target.value)}/></label><label>О себе<textarea value={profileBio} maxLength={240} rows={3} onChange={e=>setProfileBio(e.target.value)}/></label><label>Аватар · PNG, JPG или WebP<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setProfileAvatar(e.target.files?.[0]||null)}/></label><div className="displayed-rewards"><span>Показывать награды</span>{(customerRewards?.achievements||[]).filter((a:any)=>a.claimed).map((a:any)=><label key={a.id}><input type="checkbox" checked={displayedRewards.includes(a.id)} onChange={e=>setDisplayedRewards(v=>e.target.checked?[...v,a.id]:v.filter(id=>id!==a.id))}/>{a.title}</label>)}</div><div className="customer-profile-actions"><button className="primary-btn" disabled={profileBusy||profileName.trim().length<2} onClick={()=>saveCustomerProfile()}>{profileBusy?'Сохраняем…':'Сохранить профиль'}</button><button className="outline-btn" onClick={customerLogout}>{t("signOut")}</button></div></div></div>
          <p className="profile-crop-hint">Чтобы кадрировать аватар, выбери изображение и нажми «Сохранить профиль».</p>
          <div className="rewards-panel" id="customer-rewards-details">
            <div className="rewards-balance"><div><small>SOUND POINTS · ТВОЙ БАЛАНС</small><strong>{customerRewards?.balance ?? 0} SP</strong></div><span className="muted">До 50% стоимости заказа можно оплатить баллами.</span></div>
            <div className="loyalty-grid">
              <article className="loyalty-card">
                <div className="loyalty-card-top"><small>СТАТУС КЛИЕНТА</small><span className="loyalty-mark">STUDIO</span></div>
                <strong className="loyalty-name">{customerRewards?.purchaseTier?.name||"Новичок"}</strong>
                <p>{customerRewards?.purchases||0} завершённых и оплаченных заказов</p>
                <div className="loyalty-progress"><i style={{width:(customerRewards?.purchaseProgress??0)+"%"}}/></div>
                <small>{customerRewards?.nextPurchaseTier?"До статуса «"+customerRewards.nextPurchaseTier.name+"» — "+Math.max(0,customerRewards.nextPurchaseTier.count-(customerRewards.purchases||0))+" заказ(а/ов).":"Высший статус достигнут."}</small>
                <span className="loyalty-rule">LEGEND открывается только за 30 завершённых покупок.</span>
              </article>
              <article className="loyalty-card community">
                <div className="loyalty-card-top"><small>СТАТУС СООБЩЕСТВА</small><span className="loyalty-mark">STREAM</span></div>
                <strong className="loyalty-name">{customerRewards?.activityTier?.name||"Слушатель"}</strong>
                <p>{customerRewards?.submitted||0} отправок · {customerRewards?.votes||0} оценок · {customerRewards?.chatMessages||0} сообщений</p>
                <div className="loyalty-progress"><i style={{width:(customerRewards?.activityProgress??0)+"%"}}/></div>
                <small>{customerRewards?.nextActivityTier?"До уровня «"+customerRewards.nextActivityTier.name+"» — "+Math.max(0,customerRewards.nextActivityTier.count-(customerRewards.activityScore||0))+" действий.":"Максимальный уровень сообщества."}</small>
                <span className="loyalty-rule">Растёт за участие в прослушках и оценки музыки. Не влияет на LEGEND.</span>
              </article>
            </div>
            <div className="orders-title"><h2>АЧИВКИ ЗА ПРОСЛУШКИ</h2><small className="muted">{customerRewards?.submitted ?? 0} отправленных треков</small></div>
            <div className="reward-list">{(customerRewards?.achievements||[]).map((a:any)=><article className={"reward-item rarity-"+(a.rarity||"common")+" "+(a.claimed?"claimed":"")} key={a.id}><span className="reward-count"><img src={`/rewards/achievements/${a.id}.svg`} alt="" aria-hidden="true"/></span><div className="reward-copy"><b>{a.title}</b><small>{a.description}</small></div><button className="reward-claim" disabled={!a.unlocked||a.claimed} onClick={()=>claimAchievement(a.id)}>{a.claimed?"Получено":a.unlocked?"Забрать +" +a.points:"+"+a.points+" SP"}</button></article>)}</div>
            <div className="reward-benefit"><b>Подарок за регистрацию · Первая дистрибуция</b><br/>{customerRewards?.benefit?.status==="used"?"Подарок уже использован. Спасибо, что выпускаешь музыку с нами.":customerRewards?.benefit?.status==="reserved"?"Подарок закреплён за твоей заявкой на дистрибуцию.":customerRewards?.benefit?.status==="available"?"Бонус доступен: оформи первую заявку на дистрибуцию.":"Бонус на первую дистрибуцию доступен новым аккаунтам."}</div>
          </div>
          </>}
          {accountTab==='security'&&<>
          <section className="customer-security-card" id="customer-security-card">
            <div><span className="eyebrow">БЕЗОПАСНОСТЬ АККАУНТА</span><h2>Почта и пароль</h2><p>Почта используется для входа и восстановления. Чтобы изменить пароль, подтверди текущий.</p></div>
            <label>ПОЧТА ДЛЯ ВХОДА<input type="email" value={customer.email} readOnly/><small>Если нужно изменить почту, напиши в поддержку — адрес пока нельзя менять самостоятельно.</small></label>
            <div className="customer-password-grid">
              <label>ТЕКУЩИЙ ПАРОЛЬ<input type="password" autoComplete="current-password" value={customerCurrentPassword} onChange={e=>setCustomerCurrentPassword(e.target.value)}/></label>
              <label>НОВЫЙ ПАРОЛЬ<input type="password" autoComplete="new-password" value={customerNewPassword} onChange={e=>setCustomerNewPassword(e.target.value)} placeholder="Не менее 12 символов"/></label>
              <label>ПОВТОРИ НОВЫЙ ПАРОЛЬ<input type="password" autoComplete="new-password" value={customerConfirmPassword} onChange={e=>setCustomerConfirmPassword(e.target.value)}/></label>
            </div>
            <button className="outline-btn" disabled={customerSecurityBusy||!customerCurrentPassword||customerNewPassword.length<12||customerNewPassword!==customerConfirmPassword} onClick={changeCustomerPassword}>{customerSecurityBusy?'Меняем пароль…':'Изменить пароль'}</button>
            {customerSecurityMessage&&<p className="notice">{customerSecurityMessage}</p>}
          </section>
          </>}
          {accountTab==='messages'&&<div className="direct-messenger">
            <aside className="direct-conversations">
              <label>{t('search')}<input value={directSearch} onChange={e=>{setDirectSearch(e.target.value);void loadDirectConversations(e.target.value)}} placeholder="Имя или профиль"/></label>
              {directConversations.map(conversation=><button className={activeConversation===conversation.id?'active':''} key={conversation.id} onClick={()=>openDirectConversation(conversation.id)}>
                {conversation.avatarUrl?<img src={conversation.avatarUrl} alt=""/>:<span>{conversation.name?.slice(0,1)}</span>}
                <div><b>{conversation.name}</b><small>{conversation.lastBody||'Начать диалог'}</small></div>{conversation.unread>0&&<i>{conversation.unread}</i>}
              </button>)}
              {directConversations.length===0&&<p className="muted">Диалогов пока нет.</p>}
            </aside>
            <section className="direct-thread">
              {activeConversation?<><div className="direct-thread-log">{directMessages.map(message=><article className={message.senderId===customer.id?'mine':'theirs'} key={message.id}>{message.body}</article>)}</div><div className="direct-compose"><input value={directDraft} onChange={e=>setDirectDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')sendDirectMessage();}} placeholder="Сообщение…"/><button className="primary-btn" onClick={sendDirectMessage}>Отправить</button></div></>:<p className="muted">Выбери диалог слева или открой профиль пользователя.</p>}
            </section>
          </div>}
          <div id="customer-notifications" className="orders-panel notification-inbox" style={{display:notificationsExpanded?'block':'none'}}>
            <div className="orders-title"><h2>УВЕДОМЛЕНИЯ · {customerNotifications.filter(item=>!item.readAt).length} НОВЫХ</h2><button className="outline-btn" onClick={loadCustomerNotifications}><RefreshIcon /> Обновить</button></div>
            <div className="push-controls">
              <div><b>УВЕДОМЛЕНИЯ НА УСТРОЙСТВО</b><small>{pushState==="enabled"?"Push включён на этом устройстве":pushState==="unsupported"?"Браузер не поддерживает push":pushState==="denied"?"Разрешение заблокировано":"Получай сообщения, даже когда сайт закрыт."}</small></div>
              {pushState==="enabled" ? <button className="outline-btn" disabled={pushBusy} onClick={disablePushNotifications}>Отключить push</button> : <button className="outline-btn" disabled={pushBusy || pushState==="unsupported" || pushState==="denied"} onClick={enablePushNotifications}>{pushBusy?"Подключаю…":"Включить push"}</button>}
            </div>
            {pushMessage && <p className="notice">{pushMessage}</p>}
            {customerNotifications.length===0 ? <p className="muted">Пока нет уведомлений. Здесь появятся новости и сообщения от ARTEMLINK STUDIO.</p> : customerNotifications.map(item=><article className={`customer-notification ${item.readAt?"read":"unread"}`} key={item.id}>
              <div><b>{item.title}</b><p>{item.body}</p><small>{new Date(item.createdAt).toLocaleString("ru-RU")}</small></div>
              {!item.readAt && <button className="outline-btn" onClick={()=>markNotificationRead(item.id)}>Прочитано</button>}
            </article>)}
          </div>
          <div className="customer-orders stream-customer-orders"><div className="orders-title"><h2>МОИ ПРОСЛУШКИ</h2><button className="outline-btn" onClick={loadCustomerStreamSubmissions}><RefreshIcon/> Обновить</button></div>{customerStreamSubmissions.length===0?<p className="muted">Ты ещё не отправлял треки на эфир. <button className="text-link" onClick={()=>setSection('stream')}>Попасть на прослушку <ArrowIcon/></button></p>:customerStreamSubmissions.map((item:any)=><article className="customer-order stream-customer-item" key={item.id}><div><b>{item.title}</b><p>{item.artist} · {item.status}</p><small>{new Date(item.createdAt).toLocaleDateString('ru-RU')} · ARTEMLINK: {item.hostScore?item.hostScore+'/10':'ожидает оценки'} · зрители: {item.communityScore?item.communityScore+'/5':'ожидает оценок'}</small></div>{item.hostComment&&<p>{item.hostComment}</p>}</article>)}</div>
          <p className="muted presence-disclosure">Для поддержки аккаунта администратор видит, когда пользователь активен на сайте. Содержимое личных сообщений и пароли не отображаются в статусе активности.</p>          <div className="customer-orders" id="customer-orders"><div className="orders-title"><h2>МОИ ЗАКАЗЫ</h2><button className="outline-btn" onClick={loadCustomerOrders}><RefreshIcon /> Обновить</button></div>{customerOrders.length===0?<p className="muted">Заказов пока нет. Создай первый проект ниже.</p>:customerOrders.map(o=><article className="customer-order" key={o.id}><div><b>{o.track}</b><p>{o.service} · {o.status}</p><small>Оплата: {o.paymentStatus||"Ожидает оплаты"} · {new Date(o.createdAt).toLocaleDateString("ru-RU")}</small>{o.price&&<small>Итоговая стоимость: {o.price}{o.pointsUsed? " · учтена скидка "+o.pointsUsed+"% ("+o.pointsUsed+" SP)":""}</small>}{o.giftApplied&&<small>Подарок регистрации: бесплатная первая дистрибуция</small>}</div><div className="customer-order-actions"><button className="outline-btn" onClick={()=>showCustomerContract(o.id)}>Условия / договор</button><button className="outline-btn" onClick={()=>loadOrderChat(o.id)}>Чат проекта</button></div>{o.versions?.map((v:any)=><div className="customer-version" key={v.id}><span>{v.label} · {v.originalName}</span><audio controls preload="none" src={`/api/files/${v.id}`}/><a href={`/api/files/${v.id}`}>Скачать</a></div>)}</article>)}</div></>}
        <div className="new-order-title"><div className="eyebrow">{customer?"Новая заявка":"Войди в аккаунт, чтобы продолжить"}</div><h2>Новая заявка</h2></div>
        <div className="form-layout"><div className="form-main">
          <label>Имя<input value={name} readOnly={Boolean(customer)} onChange={e=>setName(e.target.value)} placeholder="Как к тебе обращаться"/></label>
          <label>Email для связи<input type="email" value={email} readOnly={Boolean(customer)} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></label>
          <label>Страна<select value={country} onChange={e=>setCountry(e.target.value as Country)}>{["Беларусь","Россия","Украина","Казахстан","Другая страна"].map(c=><option key={c}>{c}</option>)}</select></label>
          <label>Что нужно сделать?<select value={service} onChange={e=>setService(e.target.value)}>{["Сведение","Сведение + мастеринг","Мастеринг","Дистрибуция","Комплексный релиз"].map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Название трека или релиза<input value={track} onChange={e=>setTrack(e.target.value)} placeholder="Название трека или релиза"/></label>
          <label>Расскажи о задаче<textarea value={brief} onChange={e=>setBrief(e.target.value)} placeholder="Какого результата хочешь добиться? Можно добавить ссылку на референс." rows={5}/></label>
          <label className="upload">Исходные файлы (можно добавить позже)<input type="file" multiple accept=".wav,.mp3,.aiff,.aif,.flac,.zip,.rar,.7z" onChange={e=>setUploadFiles(Array.from(e.target.files || []))} /><small>WAV, MP3, AIFF, FLAC или архивы. До 10 файлов и 200 МБ суммарно за одну загрузку. Файлы хранятся в закрытой папке и доступны только владельцу.</small>{uploadFiles.length > 0 && <small className="selected-files">Выбрано файлов: {uploadFiles.length} · {(uploadFiles.reduce((n,f)=>n+f.size,0)/1024/1024).toFixed(1)} МБ</small>}</label>
          <div className="step-help"><b>ЧТО ДАЛЬШЕ?</b><p>После заявки я посмотрю материалы и уточню детали. Затем назову стоимость и срок — оплачивать до согласования не нужно.</p></div>
          <button className="primary-btn" disabled={!customer} onClick={createOrder}>Отправить заявку <ArrowIcon /></button>
          {notice && <p className="notice">{notice}</p>}
        </div><aside className="summary"><span className="eyebrow">СНАЧАЛА ОБСУДИМ</span><h3>{service}</h3><p>Страна: {country} · Валюта: {currency}</p><div className="rule"/><p className="muted">Заявка ни к чему не обязывает. Сначала я посмотрю материалы, уточню детали и назову цену и срок. Работа начнётся только после твоего согласия.</p></aside></div>{orderChatId&&<div className="orders-panel project-chat"><div className="orders-title"><h2>ЧАТ ПРОЕКТА</h2><button className="outline-btn" onClick={()=>setOrderChatId("")}>Закрыть</button></div><div className="support-chat-log">{orderMessages.map(m=><div className={`chat-bubble ${m.senderRole}`} key={m.id}><b>{m.senderName}</b><p>{m.body}</p></div>)}</div><textarea value={orderReply} onChange={e=>setOrderReply(e.target.value)} placeholder="Вопросы по сведению, замечания к версии…"/><button className="primary-btn" onClick={sendOrderMessage}>Отправить</button></div>}
      </section>}

      {section === "owner" && <section className="workspace">
        <button className="back" onClick={()=>setSection("home")}><ArrowIcon direction="left" /> На публичный сайт</button>
        <div className="eyebrow">АРТЕМЛИНК / ЗАЩИЩЁННОЕ УПРАВЛЕНИЕ</div>
        {!ownerAuthenticated ? <div className="admin-login">
          <h1 className="workspace-title">{setupRequired ? "СОЗДАНИЕ ВЛАДЕЛЬЦА." : "ВХОД В СИСТЕМУ."}</h1>
          <p className="muted">{setupRequired ? "Первый запуск. Придумай пароль не короче 12 символов. Первичная настройка разрешена только с этого компьютера." : "Доступ только для владельца ARTEMLINK STUDIO."}</p>
          <label className="admin-password">{setupRequired ? "ПРИДУМАЙТЕ ПАРОЛЬ" : "ПАРОЛЬ ВЛАДЕЛЬЦА"}<input type="password" autoComplete="current-password" value={ownerPassword} onChange={e=>setOwnerPassword(e.target.value)} placeholder="Не менее 12 символов" onKeyDown={e=>{if(e.key==="Enter") ownerAuth();}} /></label>
          <button className="primary-btn" disabled={ownerBusy || ownerPassword.length < (setupRequired ? 12 : 1)} onClick={ownerAuth}>{ownerBusy ? "Подождите…" : setupRequired ? <>Создать учётную запись <ArrowIcon /></> : <>Войти <ArrowIcon /></>}</button>
          {ownerError && <p className="notice">{ownerError}</p>}
        </div> : <>
          <div className="admin-heading"><h1 className="workspace-title">ПАНЕЛЬ ВЛАДЕЛЬЦА.</h1><div><button className="outline-btn" onClick={()=>{setOwnerPreview(true);setSection("home");}}>Посмотреть сайт как клиент <ArrowIcon /></button> <button className="outline-btn" onClick={ownerLogout}>Выйти</button></div></div>
          <div className="admin-section-tabs"><button className={ownerTab==="overview"?"active":""} onClick={()=>setOwnerTab("overview")}>Обзор и заказы</button><button className={ownerTab==="distribution"?"active":""} onClick={()=>setOwnerTab("distribution")}>Дистрибуция · {orders.filter(o=>o.service==="Дистрибуция").length}</button><button className={ownerTab==="stream"?"active":""} onClick={()=>setOwnerTab("stream")}>Стрим-прослушка · {streamSubmissions.length}</button><button className={ownerTab==="rewards"?"active":""} onClick={()=>setOwnerTab("rewards")}>Награды</button></div>
          {ownerTab==="distribution" && <div className="admin-distribution-card" id="admin-distribution">
            <div className="orders-title"><h2>ЗАЯВКИ НА ДИСТРИБУЦИЮ · {orders.filter(o=>o.service==="Дистрибуция").length}</h2><button className="outline-btn" onClick={loadOrders}><RefreshIcon/> Обновить</button></div>
            <p className="muted">Отдельный список релизов, отправленных через форму дистрибуции. Метаданные собраны в одной карточке для проверки перед отправкой на площадки.</p>
            {orders.filter(o=>o.service==="Дистрибуция").length===0 ? <p className="muted">Заявок на дистрибуцию пока нет.</p> : orders.filter(o=>o.service==="Дистрибуция").map(order=><article className="admin-distribution-item" key={order.id}>
              <div className="orders-title"><div><h3>{order.track}</h3><p className="muted">{order.name} · {order.email} · {new Date(order.createdAt).toLocaleString("ru-RU")}</p></div><span className="online-indicator">{order.status}</span></div>
              <pre>{order.brief}</pre>
              {order.files && order.files.length>0 && <div className="order-files"><b>ФАЙЛЫ РЕЛИЗА</b>{order.files.map(file=><a key={file.id} href={"/api/files/"+file.id}>{file.originalName} · {(file.size/1024/1024).toFixed(1)} МБ <ArrowIcon direction="down"/></a>)}</div>}
              <div className="admin-distribution-actions"><label>Статус заявки<select value={order.status} onChange={e=>changeOrderStatus(order.id,e.target.value)}>{["Новый","В работе","Ожидает ответа","Завершён","Отменён"].map(status=><option key={status}>{status}</option>)}</select></label><button className="outline-btn" onClick={()=>loadOrderChat(order.id)}>Открыть чат заявки <ArrowIcon/></button></div>
            </article>)}
          </div>}
          {ownerTab==="stream" && <div className="admin-distribution-card"><div className="orders-title"><div><h2>ТРЕКИ НА ПРОСЛУШКУ · {streamSubmissions.length}</h2><p className="muted">Отдельная очередь стрима · <a href="/stream-view" target="_blank" rel="noreferrer">OBS Stream View ↗</a></p></div><button className="outline-btn" onClick={loadStreamSubmissions}><RefreshIcon/> Обновить</button></div>{streamSubmissions.length===0?<p className="muted">Очередь пока пуста.</p>:streamSubmissions.map(item=><article className="admin-distribution-item stream-admin-item" key={item.id}><div className="orders-title"><div><h3>{item.title}</h3>          <p className="muted">{item.artist} · {item.name}</p></div></div>{item.genre&&<p className="muted">{item.genre}</p>}{item.profileUrl&&<a href={item.profileUrl} target="_blank" rel="noreferrer">Профиль исполнителя ↗</a>}{item.comment&&<p>{item.comment}</p>}{item.audioFileId&&<div className="stream-audio-row"><audio controls preload="none" src={'/api/stream/audio/'+item.audioFileId} onPlay={()=>changeStreamStatus(item.id,'В эфире')} onPause={event=>{const audio=event.currentTarget;if(Number.isFinite(audio.duration)&&audio.currentTime<audio.duration-.1)changeStreamStatus(item.id,'В очереди');}} onEnded={()=>changeStreamStatus(item.id,'Прослушан')}/><a href={'/api/stream/audio/'+item.audioFileId} download>{item.originalName||'Аудиофайл'} · {((item.audioSize||0)/1024/1024).toFixed(1)} МБ <ArrowIcon direction="down"/></a></div>}<div className="rating-controls">          <label className="owner-score-slider">Оценка ARTEMLINK <strong>{streamScoreDraft[item.id]??item.hostScore??8}/10</strong><input type="range" min="1" max="10" value={streamScoreDraft[item.id]??item.hostScore??8} onChange={e=>setStreamScoreDraft(v=>({...v,[item.id]:Number(e.target.value)}))}/></label><input maxLength={300} placeholder="Короткий комментарий (необязательно)" value={streamCommentDraft[item.id]??item.hostComment??''} onChange={e=>setStreamCommentDraft(v=>({...v,[item.id]:e.target.value}))}/><button className={'primary-btn rating-action '+(ratedCelebration===item.id?'celebrate':'')} onClick={()=>saveStreamRating(item.id)}>Поставить оценку ✦</button></div></article>)}</div>}
          {ownerTab==="rewards"&&<div className="orders-panel owner-awards-panel"><div className="orders-title"><h2>ВЫДАЧА НАГРАД</h2><button className="outline-btn" onClick={loadCustomerAccounts}>Обновить пользователей</button></div><p className="muted">Выдай или забери награду пользователя. Награды могут отображаться в публичном профиле.</p><div className="owner-award-form"><label>ПОЛЬЗОВАТЕЛЬ<select value={ownerAwardCustomer} onChange={e=>setOwnerAwardCustomer(e.target.value)}><option value="">Выбери пользователя</option>{customerAccounts.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label><label>НАЗВАНИЕ НАГРАДЫ<input value={ownerAwardTitle} maxLength={80} onChange={e=>setOwnerAwardTitle(e.target.value)} placeholder="Например: Золотой микс"/></label><label>РЕДКОСТЬ<select value={ownerAwardRarity} onChange={e=>setOwnerAwardRarity(e.target.value)}>{['common','rare','epic','legendary','mythic'].map(r=><option value={r} key={r}>{r}</option>)}</select></label><label>ОЧКИ<input type="range" min="0" max="100" value={ownerAwardPoints} onChange={e=>setOwnerAwardPoints(Number(e.target.value))}/><strong>{ownerAwardPoints} SP</strong></label><button className="primary-btn" disabled={!ownerAwardCustomer||!ownerAwardTitle.trim()} onClick={grantOwnerAward}>Выдать награду ✦</button><label>ID НАГРАДЫ ДЛЯ ОТЗЫВА<input value={ownerAwardId} onChange={e=>setOwnerAwardId(e.target.value)} placeholder="award ID"/></label><button className="outline-btn danger-btn" disabled={!ownerAwardCustomer||!ownerAwardId.trim()} onClick={revokeOwnerAward}>Забрать награду</button></div></div>}
          {ownerTab==="overview" && <>
          <div className="admin-card storage-settings"><span>ПАПКА ДЛЯ ИСХОДНИКОВ И ВЕРСИЙ</span><p className="storage-path">{uploadDestination || "Пока используется папка данных приложения по умолчанию."}</p><button className="outline-btn" onClick={chooseUploadDestination}>Выбрать папку на компьютере <ArrowIcon /></button><small>Клиенты не видят этот путь и не могут его менять. Настройка действует для новых загрузок.</small>{destinationMessage && <p className="notice">{destinationMessage}</p>}</div>
          <div className="orders-panel notification-admin">
            <div className="orders-title"><h2>ЦЕНТР УВЕДОМЛЕНИЙ</h2><button className="outline-btn" onClick={loadNotificationSettings}><RefreshIcon /> Обновить</button></div>
            <p className="muted">Отправляй сообщения в личные кабинеты и push на устройства, где клиенты разрешили уведомления. Подписанных устройств сейчас: {pushSubscriptionsCount}. Уведомление в кабинете сохраняется независимо от push-доставки.</p>
            <label className="admin-password">ПОЛУЧАТЕЛИ<select value={notificationTarget} onChange={e=>setNotificationTarget(e.target.value)}><option value="all">Все клиенты ({notificationCustomers.length})</option>{notificationCustomers.map(item=><option key={item.id} value={item.id}>{item.name} · {item.email}</option>)}</select></label>
            <label className="admin-password">ЗАГОЛОВОК<input value={notificationTitle} maxLength={80} onChange={e=>setNotificationTitle(e.target.value)} placeholder="Например: Готова новая версия трека" /></label>
            <label className="admin-password">ТЕКСТ СООБЩЕНИЯ<textarea value={notificationBody} maxLength={500} rows={4} onChange={e=>setNotificationBody(e.target.value)} placeholder="Напиши, что важно сообщить клиентам…" /></label>
            <label className="admin-password">ССЫЛКА ПРИ НАЖАТИИ<input value={notificationUrl} maxLength={300} onChange={e=>setNotificationUrl(e.target.value)} placeholder="/" /></label>
            <button className="primary-btn" disabled={notificationBusy || !notificationTitle.trim() || !notificationBody.trim() || notificationCustomers.length===0} onClick={sendNotification}>{notificationBusy?"Отправляю…":"Отправить уведомление"} <ArrowIcon /></button>
            {notificationStatus && <p className="notice">{notificationStatus}</p>}
            <small className="muted">Push не гарантирует доставку, если устройство офлайн, пользователь запретил уведомления или браузер не поддерживает Web Push. Само сообщение всё равно останется в личном кабинете.</small>
          </div>
           <div className="admin-card storage-settings">
             <span>БЕЗОПАСНОСТЬ АККАУНТА ВЛАДЕЛЬЦА</span>
             <p className="muted">Смена пароля завершает все остальные активные сессии владельца. Используй уникальный пароль, который не применяешь на других сайтах.</p>
             <label className="admin-password">ТЕКУЩИЙ ПАРОЛЬ<input type="password" autoComplete="current-password" value={currentOwnerPassword} onChange={e=>setCurrentOwnerPassword(e.target.value)} /></label>
             <label className="admin-password">НОВЫЙ ПАРОЛЬ<input type="password" autoComplete="new-password" value={newOwnerPassword} onChange={e=>setNewOwnerPassword(e.target.value)} placeholder="Не менее 12 символов" /></label>
             <label className="admin-password">ПОВТОРИ НОВЫЙ ПАРОЛЬ<input type="password" autoComplete="new-password" value={confirmOwnerPassword} onChange={e=>setConfirmOwnerPassword(e.target.value)} /></label>
             <button className="outline-btn" disabled={passwordChangeBusy || !currentOwnerPassword || newOwnerPassword.length < 12 || newOwnerPassword !== confirmOwnerPassword} onClick={changeOwnerPassword}>{passwordChangeBusy ? "Изменяю…" : "Изменить пароль и завершить остальные сессии"}</button>
             {passwordChangeMessage && <p className="notice">{passwordChangeMessage}</p>}
           </div>
          {isDesktopApp && <div className="admin-card server-settings-card">
            <div className="server-settings-head"><div><span>РЕСУРСЫ ЛОКАЛЬНОГО СЕРВЕРА</span><p className="server-state"><i className={serverStatus.running ? "status-dot online" : "status-dot"}/>{serverStatus.running ? `Работает · PID ${serverStatus.pid ?? "—"}` : "Остановлен"}</p></div><button className="outline-btn" onClick={loadServerSettings}>Обновить</button></div>
            <div className="server-settings-grid">
              <label>ЛИМИТ ПАМЯТИ NODE.JS (HEAP)<select value={serverSettings.memoryMb} onChange={e=>setServerSettings(v=>({...v,memoryMb:Number(e.target.value)}))}>{[768,1024,1536,2048,3072,4096].map(v=><option key={v} value={v}>{v>=1024?`${(v/1024).toFixed(v%1024?1:0)} ГБ`:`${v} МБ`}</option>)}</select></label>
              <label>РЕЖИМ НАГРУЗКИ<select value={serverSettings.cpuMode} onChange={e=>setServerSettings(v=>({...v,cpuMode:e.target.value as "eco"|"balanced"|"performance"}))}><option value="eco">Экономичный — низкий приоритет, пул 2</option><option value="balanced">Сбалансированный — ниже обычного, пул 4</option><option value="performance">Производительный — обычный приоритет, пул 8</option></select></label>
            </div>
            <p className="muted">Память задаёт лимит JavaScript heap, а режим меняет приоритет процесса Windows и размер пула фоновых потоков. Это не закрепление ядер и не жёсткий процент CPU; полный расход памяти процесса будет выше лимита heap.</p>
            <div className="lan-access-settings"><span>ДОСТУП ИЗ ЛОКАЛЬНОЙ СЕТИ</span><label className="check"><input type="checkbox" checked={lanAccessDraft} onChange={e=>setLanAccessDraft(e.target.checked)}/> Разрешить подключение других устройств в моей Wi-Fi / Ethernet сети</label><p className="muted">При включении сайт будет доступен устройствам в той же локальной сети. Административный вход и настройки владельца остаются доступны только на компьютере с сервером. Интернет-доступ и проброс портов роутера не включаются.</p>{serverStatus.lanAccess && serverStatus.lanAddresses.length>0 ? <div className="lan-addresses"><b>Адреса для устройств в сети:</b>{serverStatus.lanAddresses.map(address=><p key={address}><code>http://{address}:3217</code></p>)}</div> : serverStatus.lanAccess ? <p className="muted">Сетевой IPv4-адрес пока не обнаружен. Проверь подключение к Wi-Fi или Ethernet.</p> : <p className="muted">Сейчас сайт доступен только на этом компьютере: http://127.0.0.1:3217</p>}</div>
            <button className="outline-btn" disabled={serverSettingsBusy} onClick={saveServerSettings}>{serverSettingsBusy ? "Сохраняю и перезапускаю…" : "Сохранить и перезапустить сервер"}</button>
            {serverSettingsMessage && <p className="notice">{serverSettingsMessage}</p>}
          </div>}
           <div className="orders-panel audit-panel">
             <div className="orders-title"><h2>ЖУРНАЛ ДЕЙСТВИЙ</h2><button className="outline-btn" onClick={loadAuditEvents}>Обновить</button></div>
             <p className="muted">Последние действия владельца и клиентов. Текст сообщений и содержимое аудиофайлов в журнал не записываются.</p>
             {auditEvents.length === 0 ? <p className="muted">Пока нет записей.</p> : auditEvents.map(event => <div className="audit-event" key={event.id}>
               <div><strong>{event.action}</strong><small>{new Date(event.createdAt).toLocaleString()}</small></div>
               <div><span>{event.actorType === "owner" ? "Владелец" : event.actorType === "customer" ? "Клиент" : "Гость / система"}</span><small>{event.entityType ? `${event.entityType} · ${event.entityId || ""}` : "Системное событие"}</small></div>
               {event.details && event.details !== "{}" && <small className="audit-details">{event.details}</small>}
             </div>)}
           </div>
          <div className="admin-grid"><div className="admin-card"><span>ПОРТФОЛИО</span><strong>{samples.length}</strong><p>Примеров в базе данных</p></div><div className="admin-card"><span>ВСЕ ЗАКАЗЫ</span><strong>{orders.length}</strong><p>Сохранены на этом компьютере</p></div><div className="admin-card"><span>НОВЫЕ ЗАКАЗЫ</span><strong>{orders.filter(o=>o.status==="Новый").length}</strong><p>Требуют внимания</p><button className="outline-btn" onClick={loadOrders}>Обновить список</button></div></div>
          <div className="orders-panel"><div className="orders-title"><h2>УПРАВЛЕНИЕ ПОРТФОЛИО</h2></div><div className="portfolio-admin-form"><input placeholder="Название трека" value={portfolioDraft.title} onChange={e=>setPortfolioDraft(v=>({...v,title:e.target.value}))}/><input placeholder="Исполнитель" value={portfolioDraft.artist} onChange={e=>setPortfolioDraft(v=>({...v,artist:e.target.value}))}/><input placeholder="Жанр" value={portfolioDraft.genre} onChange={e=>setPortfolioDraft(v=>({...v,genre:e.target.value}))}/><textarea placeholder="Описание / особенности сведения" value={portfolioDraft.description} onChange={e=>setPortfolioDraft(v=>({...v,description:e.target.value}))}/><label>Исходник (необязательно)<input type="file" accept=".wav,.mp3,.flac,.aiff,.aif" onChange={e=>setPortfolioOriginal(e.target.files?.[0]||null)}/></label><label>Обработанная версия<input type="file" accept=".wav,.mp3,.flac,.aiff,.aif" onChange={e=>setPortfolioMixed(e.target.files?.[0]||null)}/></label><button className="primary-btn" onClick={addPortfolio}>Добавить пример в портфолио <ArrowIcon /></button></div>{samples.map(s=><div className="portfolio-admin-row editable" key={s.id}><div className="portfolio-edit-fields"><input value={s.title} onChange={e=>setSamples(v=>v.map(x=>x.id===s.id?{...x,title:e.target.value}:x))}/><input value={s.artist} onChange={e=>setSamples(v=>v.map(x=>x.id===s.id?{...x,artist:e.target.value}:x))}/><input value={s.genre} onChange={e=>setSamples(v=>v.map(x=>x.id===s.id?{...x,genre:e.target.value}:x))}/><textarea value={s.description||""} onChange={e=>setSamples(v=>v.map(x=>x.id===s.id?{...x,description:e.target.value}:x))}/><label>Заменить исходник<input type="file" accept=".wav,.mp3,.flac,.aiff,.aif" onChange={e=>setPortfolioReplaceFiles(v=>({...v,[s.id]:{...v[s.id],original:e.target.files?.[0]||null}}))}/></label><label>Заменить обработанную версию<input type="file" accept=".wav,.mp3,.flac,.aiff,.aif" onChange={e=>setPortfolioReplaceFiles(v=>({...v,[s.id]:{...v[s.id],mixed:e.target.files?.[0]||null}}))}/></label><button className="outline-btn" onClick={()=>savePortfolioEdit(s)}>Сохранить изменения</button></div><button className="outline-btn danger-btn" onClick={()=>removePortfolio(s.id)}>Удалить</button></div>)}</div>
          <div className="orders-panel"><div className="orders-title"><h2>СОЦИАЛЬНЫЕ СЕТИ</h2><button className="outline-btn" onClick={saveSocialLinks}>Сохранить</button></div>{socialLinks.map((link,i)=><div className="social-admin-row" key={link.id}><input value={link.platform} onChange={e=>setSocialLinks(v=>v.map((x,j)=>j===i?{...x,platform:e.target.value}:x))}/><input value={link.url} onChange={e=>setSocialLinks(v=>v.map((x,j)=>j===i?{...x,url:e.target.value}:x))}/><button className="outline-btn" onClick={()=>setSocialLinks(v=>v.filter((_,j)=>j!==i))}><CloseIcon /></button></div>)}<div className="social-admin-row"><input value={socialDraft.platform} onChange={e=>setSocialDraft(v=>({...v,platform:e.target.value}))} placeholder="Telegram / Instagram"/><input value={socialDraft.url} onChange={e=>setSocialDraft(v=>({...v,url:e.target.value}))} placeholder="https://…"/><button className="outline-btn" onClick={()=>{if(socialDraft.platform&&socialDraft.url){setSocialLinks(v=>[...v,{id:crypto.randomUUID(),...socialDraft}]);setSocialDraft({platform:"Telegram",url:""});}}}>Добавить</button></div></div>
          <div className="orders-panel"><div className="orders-title"><h2>ВОССТАНОВЛЕНИЕ АККАУНТОВ</h2><button className="outline-btn" onClick={loadPasswordResetRequests}><RefreshIcon /> Обновить</button></div>{passwordResetRequests.length===0?<p className="muted">Новых запросов на восстановление нет.</p>:passwordResetRequests.map(r=><div className="order-row" key={r.id}><div className="order-main"><b>{r.name}</b><span>{r.email}</span><small>Запрос: {new Date(r.createdAt).toLocaleString("ru-RU")}{r.linkIssued?" · Ссылка уже выдана":""}</small></div><div>{issuedResetLinks[r.id]?<a className="text-link" href={issuedResetLinks[r.id]}>{"Ссылка создана · 30 минут"}</a>:<button className="outline-btn" onClick={()=>issuePasswordResetLink(r.id)}>Создать ссылку</button>}</div></div>)}</div>
          <div className="orders-panel"><div className="orders-title"><h2>ОБРАЩЕНИЯ В ПОДДЕРЖКУ</h2><button className="outline-btn" onClick={loadSupportThreads}><RefreshIcon /> Обновить</button></div>{supportThreads.map(t=><button className="support-thread-row" key={t.id} onClick={()=>loadAdminSupport(t.id)}>{t.name} · {t.email} · {new Date(t.updatedAt).toLocaleString("ru-RU")}</button>)}{selectedSupportThread&&<><div className="support-chat-log">{supportMessages.map(m=><div className={`chat-bubble ${m.senderRole}`} key={m.id}><b>{m.senderName}</b><p>{m.body}</p></div>)}</div><textarea value={supportReply} onChange={e=>setSupportReply(e.target.value)} placeholder="Ответ клиенту…"/><button className="primary-btn" onClick={sendAdminSupportReply}>Ответить</button></>}</div>
          <div className="orders-panel"><div className="orders-title"><h2>АККАУНТЫ КЛИЕНТОВ · {customerAccounts.length}</h2><button className="outline-btn" onClick={loadCustomerAccounts}><RefreshIcon /> Обновить</button></div>{customerAccounts.length===0?<p className="muted">Зарегистрированных аккаунтов пока нет.</p>:customerAccounts.map(c=>{const online=onlineCustomers.some(u=>u.id===c.id);return <div className="order-row" key={c.id}><div className="order-main">          <b>{c.name}</b><span>Аккаунт клиента</span><small>Регистрация: {new Date(c.createdAt).toLocaleString("ru-RU")}</small></div><span className={`online-indicator ${online?"is-online":"is-offline"}`}>{online?"В сети":"Не в сети"}</span></div>;})}<p className="muted">Пароли не отображаются: в базе хранятся только необратимые хеши. Для помощи используй раздел восстановления аккаунтов выше.</p></div>
          <div className="orders-panel"><div className="orders-title"><h2>ПОЛЬЗОВАТЕЛИ ОНЛАЙН · {onlineCustomers.length}</h2><button className="outline-btn" onClick={loadOnlineCustomers}><RefreshIcon /> Обновить</button></div>{onlineCustomers.length===0?<p className="muted">Сейчас активных пользователей нет.</p>:onlineCustomers.map(u=><div className="order-row" key={u.id}><div className="order-main">          <b>{u.name}</b><span>Активный клиент</span><small>Активность: {new Date(u.lastSeen).toLocaleString("ru-RU")} · Раздел: {u.currentPage||"сайт"}</small></div><span className="online-indicator is-online">В сети</span></div>)}</div>
          <div className="orders-panel"><div className="orders-title"><h2>{showArchivedOrders?"АРХИВ ЗАКАЗОВ":"ЗАКАЗЫ КЛИЕНТОВ"}</h2><div><button className="outline-btn" onClick={()=>setShowArchivedOrders(v=>!v)}>{showArchivedOrders?"Показать активные":"Архив заказов"}</button> <button className="outline-btn" onClick={loadOrders}><RefreshIcon /> Обновить</button></div></div>
          <p className="muted">Онлайн-эквайринг пока не подключён. Отмечай оплату вручную только после фактического поступления денег.</p>{(showArchivedOrders?archivedOrders:orders).length === 0 ? <p className="muted">{showArchivedOrders?"Архив пуст.":"Пока заказов нет. Когда клиент отправит форму на сайте, заказ появится здесь."}</p> : (showArchivedOrders?archivedOrders:orders).map(order=><article className="order-row" key={order.id}><div className="order-main"><b>{order.track}</b><span>{order.name} · {order.email}</span><small>{order.service} · {order.country} · {new Date(order.createdAt).toLocaleString("ru-RU")}</small>{order.brief && <p>{order.brief}</p>}<div className="contract-admin"><input placeholder="Цена" value={contractDrafts[order.id]?.price??""} onChange={e=>setContractDrafts(v=>({...v,[order.id]:{price:e.target.value,currency:v[order.id]?.currency||currency,dueDate:v[order.id]?.dueDate||"",scope:v[order.id]?.scope||order.service,revisions:v[order.id]?.revisions||"1"}}))}/><input placeholder="Валюта" value={contractDrafts[order.id]?.currency??currency} onChange={e=>setContractDrafts(v=>({...v,[order.id]:{price:v[order.id]?.price||"",currency:e.target.value,dueDate:v[order.id]?.dueDate||"",scope:v[order.id]?.scope||order.service,revisions:v[order.id]?.revisions||"1"}}))}/><input placeholder="Срок" value={contractDrafts[order.id]?.dueDate??""} onChange={e=>setContractDrafts(v=>({...v,[order.id]:{price:v[order.id]?.price||"",currency:v[order.id]?.currency||currency,dueDate:e.target.value,scope:v[order.id]?.scope||order.service,revisions:v[order.id]?.revisions||"1"}}))}/><input placeholder="Раунды правок" value={contractDrafts[order.id]?.revisions??"1"} onChange={e=>setContractDrafts(v=>({...v,[order.id]:{price:v[order.id]?.price||"",currency:v[order.id]?.currency||currency,dueDate:v[order.id]?.dueDate||"",scope:v[order.id]?.scope||order.service,revisions:e.target.value}}))}/><textarea placeholder="Состав работ" value={contractDrafts[order.id]?.scope??order.service} onChange={e=>setContractDrafts(v=>({...v,[order.id]:{price:v[order.id]?.price||"",currency:v[order.id]?.currency||currency,dueDate:v[order.id]?.dueDate||"",scope:e.target.value,revisions:v[order.id]?.revisions||"1"}}))}/><button className="outline-btn" onClick={()=>saveOrderContract(order.id)}>Сохранить условия договора</button><span>Оплата: {order.paymentStatus||"Ожидает оплаты"}</span><button className="outline-btn" onClick={()=>markOrderPaid(order.id,order.paymentStatus==="Оплачен"?"Ожидает оплаты":"Оплачен")}>{order.paymentStatus==="Оплачен"?"Снять отметку оплаты":"Подтвердить оплату"}</button><button className="outline-btn" onClick={()=>archiveOrder(order.id,!showArchivedOrders)}>{showArchivedOrders?"Вернуть в заказы":"Скрыть в архив"}</button><button className="outline-btn" onClick={()=>loadOrderChat(order.id)}>Открыть чат проекта</button></div>{order.files && order.files.length > 0 && <div className="order-files"><b>ИСХОДНИКИ КЛИЕНТА</b>{order.files.map(file=><a key={file.id} href={`/api/files/${file.id}`}>{file.originalName} · {(file.size/1024/1024).toFixed(1)} МБ <ArrowIcon direction="down" /></a>)}</div>}
            <div className="order-files version-files"><b>ГОТОВЫЕ ВЕРСИИ ПРОЕКТА</b>{(order.versions || []).map(version=><div className="version-item" key={version.id}><span>{version.label} · {version.originalName}</span><audio controls preload="none" src={`/api/files/${version.id}`}/><a href={`/api/files/${version.id}`}>Скачать <ArrowIcon direction="down" /></a></div>)}
            <div className="version-upload"><input value={versionLabels[order.id] || ""} onChange={e=>setVersionLabels(current=>({...current,[order.id]:e.target.value}))} placeholder="Например: Mix v1 / Master Final"/><input type="file" accept=".wav,.mp3,.flac,.aiff,.aif" onChange={e=>setVersionFiles(current=>({...current,[order.id]:e.target.files?.[0] || null}))}/><button className="outline-btn" disabled={versionBusy===order.id} onClick={()=>uploadVersion(order.id)}>{versionBusy===order.id ? "Загружаю…" : "Загрузить версию"}</button></div></div></div><select aria-label="Статус заказа" value={order.status} onChange={e=>changeOrderStatus(order.id,e.target.value)}>{["Новый","В работе","Ожидает ответа","Завершён","Отменён"].map(status=><option key={status}>{status}</option>)}</select></article>)}
          {orderChatId&&<div className="project-chat"><div className="orders-title"><h3>ЧАТ ПРОЕКТА</h3><button className="outline-btn" onClick={()=>setOrderChatId("")}>Закрыть</button></div><div className="support-chat-log">{orderMessages.map(m=><div className={`chat-bubble ${m.senderRole}`} key={m.id}><b>{m.senderName}</b><p>{m.body}</p></div>)}</div><textarea value={orderReply} onChange={e=>setOrderReply(e.target.value)} placeholder="Ответ клиенту…"/><button className="primary-btn" onClick={sendOrderMessage}>Отправить</button></div>}
          </div>
          {ownerError&&<p className="notice">{ownerError}</p>}
          <p className="notice">Пароли хранятся в виде криптографического хеша, а доступ к заказам проверяется сервером. Исходники и версии хранятся вне публичной папки и скачиваются только после входа владельца. Антивирусная проверка, резервные копии и 2FA ещё не реализованы. Не подключай публичный туннель до их реализации.</p>
          </>}
        </>}
      </section>}

      {contractOpen && <div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>setContractOpen(false)}><CloseIcon /></button><div className="eyebrow">ПРЕДВАРИТЕЛЬНЫЙ ПРОСМОТР</div><h2>УСЛОВИЯ ЗАКАЗА</h2><p>Это пока не готовый к подписанию юридический документ. После выбора применимого права подготовим отдельный договор между двумя физическими лицами.</p><div className="contract-preview"><b>Заказчик:</b> {name}<br/><b>Исполнитель:</b> Артём (ФИО и данные будут добавлены)<br/><b>Страна заказчика:</b> {country}<br/><b>Услуга:</b> {service}<br/><b>Проект:</b> {track}<br/><b>Описание:</b> {brief || "Не указано"}<br/><b>Цена и срок:</b> согласуются отдельно до заключения договора.</div><label className="check"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> Я понимаю, что это предварительный просмотр, а не подписание договора.</label><button className="primary-btn" disabled={!accepted} onClick={()=>{setContractOpen(false);setNotice("Данные сохранены только в демонстрации. Подписание будет включено после реализации юридического модуля.");}}>Подтвердить ознакомление</button></div></div>}

      {publicProfile&&<div className="modal-backdrop" onClick={event=>{if(event.target===event.currentTarget)setPublicProfile(null);}}><section className="modal public-profile-modal"><button className="modal-close" onClick={()=>setPublicProfile(null)}><AppIcon name="close"/></button><div className="public-profile-head">{publicProfile.avatarUrl?<img src={publicProfile.avatarUrl} alt=""/>:<span>{publicProfile.name?.slice(0,1)}</span>}<div><span className="eyebrow">{t('publicProfile')}</span><h2>{publicProfile.name}</h2><small className={publicProfile.online?'is-online':'is-offline'}>{publicProfile.online?t('online'):t('offline')}</small></div></div>{publicProfile.bio&&<p>{publicProfile.bio}</p>}<div className="public-profile-stats"><div><b>{publicProfile.points||0}</b><span>SP</span></div><div><b>{publicProfile.submitted||0}</b><span>Треки</span></div><div><b>{publicProfile.ratings||0}</b><span>Оценки</span></div><div><b>{publicProfile.chatMessages||0}</b><span>Сообщения</span></div></div>{publicProfile.rewards?.length>0&&<div className="public-profile-rewards">{publicProfile.rewards.map((reward:any)=><span className={`profile-trophy rarity-${reward.rarity}`} key={reward.id}><img src={`/rewards/achievements/${reward.id.startsWith('stream_')?reward.id:'stream_1'}.svg`} alt="" aria-hidden="true"/>{reward.title}</span>)}</div>}<button className="primary-btn" onClick={()=>{if(customer){setAccountTab('messages');setSection('client');void loadDirectConversations();setActiveConversation(publicProfile.id);void openDirectConversation(publicProfile.id);}setPublicProfile(null);}}>{t('sendMessage')}</button></section></div>}

      {profileCropUrl&&<div className="modal-backdrop avatar-crop-backdrop" onClick={event=>{if(event.target===event.currentTarget)closeAvatarCrop();}}><section className="modal avatar-crop-modal"><button className="modal-close" onClick={closeAvatarCrop} aria-label="Закрыть">×</button><span className="eyebrow">ПРОФИЛЬ / АВАТАР</span><h2>Кадрирование</h2><p>Перетащи изображение, чтобы выбрать область. Увеличь его, если нужно.</p><canvas ref={cropCanvasRef} width={280} height={280} className="avatar-crop-canvas" onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);cropDragRef.current={x:event.clientX,y:event.clientY,offsetX:profileCropOffset.x,offsetY:profileCropOffset.y};}} onPointerMove={event=>{const drag=cropDragRef.current;if(drag)setProfileCropOffset({x:Math.max(-250,Math.min(250,drag.offsetX+event.clientX-drag.x)),y:Math.max(-250,Math.min(250,drag.offsetY+event.clientY-drag.y))});}} onPointerUp={()=>{cropDragRef.current=null;}} onPointerCancel={()=>{cropDragRef.current=null;}} aria-label="Область кадрирования аватара"/><label className="avatar-crop-zoom">МАСШТАБ<input type="range" min="1" max="3" step=".01" value={profileCropZoom} onChange={event=>setProfileCropZoom(Number(event.target.value))}/></label><div className="customer-profile-actions"><button className="outline-btn" onClick={closeAvatarCrop}>Отмена</button><button className="primary-btn" disabled={profileBusy} onClick={applyAvatarCrop}>{profileBusy?'Сохраняем…':'Кадрировать и сохранить'}</button></div></section></div>}

      {ownerPreview && isDesktopApp && <div className="preview-ribbon"><span>ПРЕДПРОСМОТР ПУБЛИЧНОГО САЙТА — КЛИЕНТСКИЙ ВИД</span><button onClick={()=>{setOwnerPreview(false);setSection("owner");}}>Вернуться в панель владельца <ArrowIcon /></button></div>}
      <footer>
        <div className="brand"><span className="brand-mark">A.</span><span>ARTEMLINK <i>STUDIO</i></span></div>
        <span>© 2026 ARTEMLINK STUDIO</span>
        <button className="footer-contact" onClick={() => setSupportOpen(true)}>Связаться</button>
        <div className="social-icons">{socialLinks.map(link=><a key={link.id} href={link.url} target="_blank" rel="noreferrer" aria-label={link.platform} title={link.platform}><SocialGlyph platform={link.platform}/></a>)}</div>
      </footer>
      {supportOpen && <div className="support-widget"><div className="support-widget-head"><b>ПОДДЕРЖКА ARTEMLINK</b><button onClick={()=>setSupportOpen(false)}><CloseIcon /></button></div>{supportThreadId ? <><div className="support-chat-log">{supportMessages.map(m=><div className={`chat-bubble ${m.senderRole}`} key={m.id}><b>{m.senderName}</b><p>{m.body}</p></div>)}</div><textarea value={supportReply} onChange={e=>setSupportReply(e.target.value)} placeholder="Напиши сообщение…"/><button className="primary-btn" onClick={sendSupportReply}>Отправить</button></> : <><p className="muted">Оставь вопрос — я отвечу в этом чате. Не закрывай браузер, чтобы сохранить доступ к переписке.</p><input value={supportName} onChange={e=>setSupportName(e.target.value)} placeholder="Твоё имя"/><input value={supportEmail} onChange={e=>setSupportEmail(e.target.value)} placeholder="E-mail"/><textarea value={supportBody} onChange={e=>setSupportBody(e.target.value)} placeholder="Чем могу помочь?"/><button className="primary-btn" onClick={submitSupport}>Отправить сообщение</button></>}</div>}
      {viewContract && <div className="modal-backdrop"><div className="modal"><button className="modal-close" onClick={()=>setViewContract(null)}><CloseIcon /></button><div className="eyebrow">УСЛОВИЯ ЗАКАЗА</div><h2>ДОГОВОР НА УСЛУГИ</h2><div className="contract-reading-label">ПОЛНЫЙ ТЕКСТ ДОГОВОРА · ПРОЧИТАЙ ПЕРЕД ПОДПИСАНИЕМ</div><div className="contract-preview"><b>Заказчик:</b> {customer?.name} · {customer?.email}<br/><b>Исполнитель:</b> ARTEMLINK STUDIO (реквизиты Исполнителя должны быть внесены в окончательную редакцию до запуска)<br/><b>Проект:</b> {customerOrders.find(o=>o.id===contractOrderId)?.track||"Музыкальный проект"}<br/><b>Услуга:</b> {customerOrders.find(o=>o.id===contractOrderId)?.service||"Аудиопроизводство"}<br/><b>Стоимость:</b> {viewContract.price} {viewContract.currency}<br/>{(customerOrders.find(o=>o.id===contractOrderId)?.giftApplied)?<><b>Подарок:</b> первая дистрибуция бесплатно<br/></>:null}{(customerOrders.find(o=>o.id===contractOrderId)?.giftApplied)?null:<><b>Скидка SOUND POINTS:</b> {contractPointsToUse}%<br/><b>К оплате после скидки:</b> {(()=>{const n=Number(String(viewContract.price).replace(",", "."));return Number.isFinite(n)?(n*(1-contractPointsToUse/100)).toFixed(2):viewContract.price;})()} {viewContract.currency}<br/></>}
<b>Срок:</b> {viewContract.dueDate||"Согласуется сторонами"}<br/><b>Количество раундов правок:</b> {viewContract.revisions}<br/><b>Состав работ:</b><br/>{viewContract.scope}<hr/><b>Основные условия</b><br/>1. Заказчик подтверждает наличие прав и разрешений на переданные аудиоматериалы, композиции, исполнения, семплы и иные объекты.<br/>2. Исполнитель использует исходники только для выполнения согласованного заказа и не публикует проект в портфолио без отдельного согласия Заказчика.<br/>3. Включённое количество правок ограничено указанным выше числом и первоначальным техническим заданием. Новые задачи согласуются и оплачиваются отдельно.<br/>4. Финальные файлы передаются после согласования результата и полной оплаты, если стороны письменно не договорились иначе.<br/>5. Стороны обязуются не раскрывать непубличные исходники, черновики и переписку, кроме случаев, необходимых для исполнения заказа или предусмотренных законом.<br/>6. Заказчик проверяет результат и направляет единый список замечаний в течение 5 календарных дней после получения версии.<br/>7. Настоящие условия являются индивидуальным заданием к договору оказания услуг. До публичного запуска в договор должны быть добавлены полные юридические данные Исполнителя и проверено применимое право.</div>{viewContract.acceptedAt?<div className="signed-contract"><p className="notice">Договор подписан: {new Date(viewContract.acceptedAt).toLocaleString("ru-RU")}. Редакция: {viewContract.versionHash?.slice(0,16)} · Подпись сохранена.</p>{viewContract.signatureData&&<img className="saved-signature" src={viewContract.signatureData} alt="Сохранённая подпись клиента"/>}<p className="muted">Сохранены подпись, идентификатор аккаунта, время и хеш редакции договора. Это простая электронная подпись, а не квалифицированная электронная подпись.</p></div>:<><p className="muted">Проверь полный текст договора выше. Подпись ниже будет связана с этой редакцией и твоим аккаунтом.</p>{!(customerOrders.find(o=>o.id===contractOrderId)?.giftApplied)&&<div className="contract-points"><label htmlFor="contract-points-range">Использовать SOUND POINTS (до 50% стоимости)</label><input id="contract-points-range" type="range" min="0" max={Number(String(viewContract.price).replace(",", "."))>0?Math.min(50,customerRewards?.balance||0):0} value={contractPointsToUse} onChange={e=>setContractPointsToUse(Number(e.target.value))}/><strong>{contractPointsToUse} SP · скидка {contractPointsToUse}%</strong><small>На балансе: {customerRewards?.balance||0} SP. Неиспользованные баллы останутся в аккаунте.</small></div>}<div className="signature-area"><label>ТВОЯ ПОДПИСЬ</label><canvas ref={signatureCanvasRef} className="signature-pad" width={640} height={180} onPointerDown={beginSignature} onPointerMove={moveSignature} onPointerUp={endSignature} onPointerCancel={endSignature} aria-label="Поле для рукописной подписи"/><div className="signature-actions"><button className="outline-btn" onClick={clearSignature}>Очистить</button><button className="primary-btn" disabled={!signatureDrawn} onClick={acceptCustomerContract}>Подписать договор <ArrowIcon /></button></div></div><p className="muted">Эта подпись фиксирует согласие с электронной редакцией договора. Для документов, где закон требует квалифицированную подпись, понадобится отдельный сертифицированный сервис.</p></>}</div></div>}
    </main>
    </LocalizedCopy>
  );
}