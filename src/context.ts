import type { ConversationFlavor } from '@grammyjs/conversations';
import type { Context, SessionFlavor } from 'grammy';

export interface SessionData {
  awaitingSbpProof: boolean;
}

export const createInitialSessionData = (): SessionData => ({
  awaitingSbpProof: false,
});

export type MyContext = ConversationFlavor<Context & SessionFlavor<SessionData>>;
