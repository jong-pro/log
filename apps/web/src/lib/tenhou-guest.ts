/** Tenhou shows every guest-login player as "NoName": it isn't one person, so it gets no page, link or stats. */
export const TENHOU_GUEST = "NoName";
export const isTenhouGuest = (name: string) => name === TENHOU_GUEST;
