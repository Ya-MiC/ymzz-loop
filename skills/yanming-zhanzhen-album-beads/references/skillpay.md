# SkillPay 上架與用量邊界

## 1. 已核對的官方資料

1. SkillPay 官網：https://skillpay.alipay.com/
2. 官方安裝與購買說明：https://skillpay.alipay.com/buildguide.md
3. 官方製作建議：https://skillpay.alipay.com/blog/how-to-build-a-good-skill
4. 支付寶 AI 按量付費接入指南：https://aipay.alipay.com/docs/ai-receive/MACHINE_PAY.html
5. 查核日期：2026-11-22。平台欄位、協議、價格與審核規則以實際上傳頁為準。

## 2. 本套件可交付的內容

1. 根目錄含 `SKILL.md` 的 ZIP 商品包。
2. 本機圖片轉換、MARD 色號對應、材料與逐格用量輸出。
3. `usage.json` 中的本地用量：一次轉換、來源像素數、網格數、實際豆數、空格數、使用色數。
4. 原圖不聯網、不收集帳號、不內嵌任何金鑰。

## 3. 不可混淆的付費能力

1. SkillPay 商品支援買斷與訂閱；這不等於已接入 Machine Pay 按量扣費。
2. 官方 Machine Pay 流程需要商家服務端呼叫 `alipay.aipay.agent.payment.precreate`，回傳 HTTP 402 與 `amtPaymentLink`，再驗證 `Payment-Proof`。
3. 驗證時必須核對 `active`、金額、商家訂單號、`resource_id`，並避免同一 `trade_no` 重複履約。
4. 本套件沒有商戶服務端、`service_id`、App ID、金鑰、訂單與權益系統，因此只報告本地用量，不產生帳單、不發起扣費。
5. 若後續按量收費，建議以「一次完成的圖片轉換」作為可服務端覆核的計量單位，不要僅信任使用者端上報的豆數或像素數。

## 4. 上架前仍需開發者完成

1. 在 SkillPay 完成本人帳號登入及所需協議簽署。
2. 在商品管理上傳 ZIP，填寫商品名稱「晏銘湛箴_畫冊_拼豆」、說明與價格。
3. 選擇買斷或訂閱。買斷會交付完整明文；訂閱的雲端保護與實際運行方式以平台當前能力為準。
4. 等待平台安全檢測與審核。本地測試通過不等於官方保證過審。
5. 若選擇訂閱或按量收費，先在真實商家環境驗證雲端執行、依賴安裝、權益和支付鏈路，不得直接宣稱已接通。
