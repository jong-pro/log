/** The small slice of the Chrome extension API we use (avoids a @types/chrome dependency). */
declare namespace chrome {
  namespace runtime {
    const id: string;
    interface MessageSender { url?: string; origin?: string; tab?: { id?: number } }
    function sendMessage(message: unknown): Promise<unknown>;
    const onMessage: {
      addListener(cb: (message: unknown, sender: MessageSender, sendResponse: (r: unknown) => void) => boolean | void): void;
    };
    const onInstalled: { addListener(cb: () => void): void };
    const onMessageExternal: {
      addListener(cb: (message: unknown, sender: MessageSender, sendResponse: (r: unknown) => void) => boolean | void): void;
    };
  }
  namespace storage {
    const local: {
      get(keys: string | string[] | null): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    };
  }
  namespace tabs {
    function create(props: { url: string }): Promise<unknown>;
    function query(q: { url: string[] }): Promise<{ id?: number }[]>;
  }
  namespace scripting {
    function executeScript(o: { target: { tabId: number }; files: string[] }): Promise<unknown>;
  }
}
