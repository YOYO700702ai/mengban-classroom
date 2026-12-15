export type LineHelpTopic = "secret" | "token" | "webhook";

export interface LineHelpContent {
  eyebrow: string;
  title: string;
  path: string;
  steps: string[];
  note?: string;
}

export const LINE_HELP_CONTENT: Record<LineHelpTopic, LineHelpContent> = {
  secret: {
    eyebrow: "第一格",
    title: "怎麼找到 Channel secret？",
    path: "LINE Developers → Provider → Messaging API channel → Basic settings",
    steps: [
      "登入 LINE Developers，選擇正確的 Provider。",
      "點進這個班級使用的 Messaging API channel。",
      "切到「Basic settings」，往下找到「Channel secret」。",
      "按複製，回到原本分頁貼進第一格。",
    ],
    note: "還沒有 Messaging API channel？請先到 LINE Official Account Manager 的「設定 → Messaging API」啟用。",
  },
  token: {
    eyebrow: "第二格",
    title: "怎麼找到 Channel access token？",
    path: "LINE Developers → Provider → Messaging API channel → Messaging API",
    steps: [
      "在同一個 Messaging API channel 切到「Messaging API」。",
      "往下找到「Channel access token (long-lived)」。",
      "若還沒有內容，按「Issue」產生；若已經有就直接複製。",
      "回到原本分頁貼進第二格。",
    ],
    note: "不要為了重來而重複按 Issue；重新發行可能讓目前正在使用的 token 失效。",
  },
  webhook: {
    eyebrow: "第三格",
    title: "Webhook URL 要貼到哪裡？",
    path: "LINE Developers → Provider → Messaging API channel → Messaging API → Webhook settings",
    steps: [
      "先在原本分頁按「複製網址」。",
      "在 Webhook settings 按「Edit」，貼上完整網址後按「Update」。",
      "按「Verify」，看到「Success」。",
      "開啟「Use webhook」。",
      "回 LINE Official Account Manager，關閉「自動回應訊息」與「加入好友歡迎訊息」，避免重複回覆。",
    ],
    note: "網址最後的班級代碼不能刪掉；LINE 才知道訊息要送到哪一班。",
  },
};

export const CODEX_LINE_SETUP_PROMPT = `請直接使用我目前開啟的瀏覽器，替我完成萌伴物語目前班級的 LINE Messaging API 串接。不要只講解步驟，也不要把我停在金鑰欄位叫我自己複製貼上。

我的目標是：我只處理登入、二階段驗證、CAPTCHA，以及你整理完成後的一次必要授權；獲得授權後，其餘能操作的步驟都由你接手完成。

請依序執行：
1. 使用目前開啟的萌伴物語「連動 LINE」頁、LINE Developers Console 與 LINE Official Account Manager。若尚未登入，帶我到登入頁並等我完成登入／2FA／CAPTCHA；完成後自動繼續，不要要求我逐步操作。
2. 先確認萌伴物語是已經上架的 HTTPS 網址（workers.dev 網址也可以）。若網址是 localhost、127.0.0.1、dev preview 或其他本機預覽，禁止設定 Webhook，請改為替我開啟已上架網址的同一頁。
3. 讀取網站目前顯示的完整班級名稱，找出最相符的 LINE 官方帳號、Provider 與 Messaging API channel。若有多個無法判斷的選項，先把非機密名稱列給我選；不要猜測。
4. 在不顯示金鑰的前提下先檢查：Messaging API 是否已啟用、是否已有 access token、萌伴物語的帳號資訊卡是否顯示相同官方帳號與「連線正常」、LINE 目前的完整 Webhook URL，以及兩個自動回覆開關。若帳號資訊卡能以名稱／Basic ID 確認是同一帳號且連線正常，就跳過金鑰重填；若只顯示「已儲存金鑰」、連線失敗或帳號不同，才把更新金鑰列入下一步授權。不要在這個檢查階段建立、發行、覆寫或送出任何資料。
5. 把接下來需要變更的動作合併成一次授權，清楚告訴我：班級名稱、LINE 官方帳號／channel 名稱、金鑰要送往的我自己架好的萌伴物語網址、是否需要啟用 Messaging API、是否需要 Issue 新 token、是否會更新已儲存金鑰、是否會改寫既有 Webhook。若所有項目都已正確且不需敏感或覆寫動作，可直接繼續檢查；否則等我回覆一次「確認執行」後，後續已列出的動作不要再逐步詢問。
6. 若尚未啟用 Messaging API，依已確認的官方帳號與 Provider 完成啟用；不要建立 LINE Login 或 LIFF。若 LINE 臨時出現未在授權摘要裡的新 Provider 選擇或不可逆設定，才再次停下來。
7. 只有需要新增或更新金鑰時，才到正確 channel 的 Basic settings 找 Channel secret，按 LINE 網頁自己的「複製」按鈕；切回萌伴物語，直接貼入第一格。不要讀出、轉錄或回報字串。
8. 只有需要新增或更新金鑰時，才到 Messaging API 分頁找 Channel access token。已有可複製的 token 就直接使用；完全未發行且已包含在授權摘要中，就按 Issue 後複製。禁止擅自 Reissue 既有 token；若只能 Reissue，必須另行說明影響並取得授權。
9. 需要新增或更新金鑰時，把 access token 直接貼入萌伴物語第二格，確認兩格仍為遮蔽狀態。若本頁尚未儲存金鑰，直接按儲存；若顯示已儲存或按鈕為更新，只有在這項覆寫已包含於授權摘要時才能更新。不要把金鑰貼到聊天室讓我轉貼。
10. 複製萌伴物語目前班級的完整 Webhook URL。它必須是已上架的 HTTPS 網址，而且班級代碼必須與目前班級一致。LINE 原欄位空白時可直接設定；完整 URL 完全相同時不必重寫；只要 origin、path 或 query 任一不同，都視為覆寫，必須已在授權摘要中明確說明才可更新。
11. 在 LINE Developers 的 Webhook settings 按 Update、Verify，確認顯示 Success，再開啟 Use webhook。
12. 到 LINE Official Account Manager 關閉「自動回應訊息」與「加入好友歡迎訊息」，避免重複回覆；不要改動其他不相關設定。
13. 回到萌伴物語確認頁面顯示金鑰已儲存。若網站提供連線測試就直接執行；若沒有，只回報 Webhook Verify 的結果，不要把「已儲存」或「Verify Success」誤說成私人 LINE 的端到端測試成功。

機密處理規則：
- Channel secret 與 access token 只能從 LINE 網頁直接搬到已確認的我自己架好的萌伴物語網址與對應欄位。
- 優先使用 LINE 的 Copy 按鈕與鍵盤直接貼上；禁止使用 clipboard.read、clipboard.readText 或其他會把剪貼簿內容回傳給你的方式。
- 不得在聊天、思考摘要、工具輸出、終端、程式碼、檔案、剪貼簿紀錄或截圖中顯示金鑰。
- 金鑰區域顯示時，禁止整頁截圖、DOM／文字快照或任何會把 credential 區內容輸出的廣泛擷取。
- 貼完 token 後，立即複製非機密的 Webhook URL，以覆蓋剪貼簿中的 token。
- 只有在瀏覽器確實無法直接安全搬運金鑰時，才把頁面停在正確欄位，請我做一次必要的手動貼上；這是最後手段。

完成後只回報：使用的官方帳號／channel 名稱、兩組金鑰是否已直接填入、是否已儲存、Webhook Verify 是否 Success、Use webhook 是否開啟、兩個自動回覆是否關閉。不得顯示、重述或部分遮罩任何金鑰。`;
