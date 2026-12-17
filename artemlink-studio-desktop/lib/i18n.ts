export type Locale = 'ru' | 'en' | 'kk' | 'uk';

export const LOCALE_LABELS: Record<Locale, string> = {
  ru: 'Русский',
  en: 'English',
  kk: 'Қазақша',
  uk: 'Українська'
};

export const translations: Record<Locale, Record<string, string>> = {
  ru: {
    home: 'Главная', services: 'Услуги', portfolio: 'Портфолио', process: 'Как работаем',
    stream: 'Прослушка', account: 'Кабинет', management: 'Управление', leaderboard: 'Рейтинг',
    season: 'Сезон', allTime: 'Всё время', artists: 'Артисты', listeners: 'Слушатели',
    notifications: 'Уведомления', security: 'Безопасность', messages: 'Сообщения',
    profile: 'Профиль', online: 'В сети', offline: 'Не в сети', publicProfile: 'Профиль',
    sendMessage: 'Написать', search: 'Поиск', unread: 'Непрочитано'
  },
  en: {
    home: 'Home', services: 'Services', portfolio: 'Portfolio', process: 'Process',
    stream: 'Listen', account: 'Account', management: 'Admin', leaderboard: 'Leaderboard',
    season: 'Season', allTime: 'All time', artists: 'Artists', listeners: 'Listeners',
    notifications: 'Notifications', security: 'Security', messages: 'Messages',
    profile: 'Profile', online: 'Online', offline: 'Offline', publicProfile: 'Profile',
    sendMessage: 'Message', search: 'Search', unread: 'Unread'
  },
  kk: {
    home: 'Басты', services: 'Қызметтер', portfolio: 'Портфолио', process: 'Процесс',
    stream: 'Тыңдау', account: 'Жеке кабинет', management: 'Басқару', leaderboard: 'Рейтинг',
    season: 'Маусым', allTime: 'Барлық уақыт', artists: 'Әншілер', listeners: 'Тыңдармандар',
    notifications: 'Хабарландырулар', security: 'Қауіпсіздік', messages: 'Хабарламалар',
    profile: 'Профиль', online: 'Желіде', offline: 'Желіден тыс', publicProfile: 'Профиль',
    sendMessage: 'Жазу', search: 'Іздеу', unread: 'Оқылмаған'
  },
  uk: {
    home: 'Головна', services: 'Послуги', portfolio: 'Портфоліо', process: 'Як ми працюємо',
    stream: 'Прослуховування', account: 'Кабінет', management: 'Керування', leaderboard: 'Рейтинг',
    season: 'Сезон', allTime: 'Увесь час', artists: 'Артисти', listeners: 'Слухачі',
    notifications: 'Сповіщення', security: 'Безпека', messages: 'Повідомлення',
    profile: 'Профіль', online: 'У мережі', offline: 'Не в мережі', publicProfile: 'Профіль',
    sendMessage: 'Написати', search: 'Пошук', unread: 'Непрочитано'
  }
};

