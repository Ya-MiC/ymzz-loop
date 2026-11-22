---
name: yanming-zhanzhen-album-beads
description: "將使用者提供的 JPG、JPEG、PNG、WebP、BMP 或 GIF 圖片一鍵轉成可製作的拼豆畫冊；逐格識別來源 RGB 與 #RRGGBB，使用 CIEDE2000 對應 MARD 色號，輸出帶色號 PNG/SVG 圖紙、逐格座標、逐色顆數、備損與分包採購估算、成品尺寸及本地用量 JSON。適用於圖片轉拼豆、像素畫轉 MARD、色卡或 HEX 查 MARD 色號、拼豆材料清單與用量統計。不用於保證實物零色差、跨品牌色號直接互換，或未接服務端時宣稱已完成 SkillPay/Machine Pay 扣費。"
metadata:
  version: "1.1.0"
  author: "晏銘湛箴 / YanMing Cao"
  license: MIT
  category: 圖像與圖紙生成
  tags: ["perler-beads", "mard", "pixel-art", "color-matching", "pattern", "material-list"]
---

# 晏銘湛箴_畫冊_拼豆

把一張圖片轉成可逐格製作、可核色、可統計材料用量的 MARD 拼豆畫冊。所有圖片處理均在本機完成；不得上傳原圖，不得要求支付密鑰，不得把本地用量統計描述為已扣費。

## 1. 必要輸入與預設值

1. 必須取得一個存在的本機圖片路徑；若只有多張圖片，逐一轉換，不把它們合成同一張圖。
2. 未指定時採用：寬度 48 格、高度依原圖比例、最多 32 色、MARD 221 個經典色、透明格留空、豆徑 5 mm、底板 29 × 29 格、每色每包 1000 顆、備損 10%。
3. 使用者指定寬度、高度、色數、豆徑、底板、包裝規格或備損比例時，以使用者參數為準。寬度與高度同時指定會按指定網格縮放；只指定一項時保持比例。
4. 需要珠光、透明、夜光、溫變或光變效果時才使用 `--palette full291`；否則不要讓特殊效果色參與自動匹配。
5. 若使用者沒有 Python 環境，改用零安裝離線版 `tools/album-beads.html`，見第 5 節。

## 2. 安裝

1. 需要 Python 3.10 以上。
2. 在本 Skill 根目錄安裝唯一的執行依賴：

```bash
python -m pip install -r scripts/requirements.txt
```

3. 依賴只有 Pillow（版本已固定於 requirements.txt）。沒有其他執行期依賴，不需要 Node、瀏覽器外掛、API Key 或網路。

## 3. 一鍵執行

1. 在本 Skill 根目錄執行：

```bash
python scripts/convert.py "圖片絕對路徑" --output "輸出資料夾絕對路徑"
```

2. 常用自訂範例：

```bash
python scripts/convert.py "圖片絕對路徑" --output "輸出資料夾絕對路徑" --width 64 --max-colors 48 --bead-mm 5 --board-width 29 --board-height 29 --pack-size 1000 --spare-percent 10
```

3. 輸出資料夾已有內容時，不得直接覆蓋；換一個新資料夾，或僅在使用者明確允許時加入 `--overwrite`。
4. 不收費的本機轉換不需要 SkillPay 商戶號、App ID、私鑰或任何網路請求。詳見 `references/skillpay.md`。

## 4. 交付與核對

1. 向使用者交付整個輸出資料夾，至少包含：
   1. `pattern.png`：逐格標示 MARD 色號的製作圖。
   2. `pattern.svg`：可無損放大與列印的向量圖。
   3. `preview.png`：按 MARD 參考色生成的效果預覽。
   4. `materials.csv`：各色號的 HEX、顆數、比例、備損、採購顆數與包數估算。
   5. `coordinates.csv`：逐格來源 HEX、MARD 色號、參考 HEX 和 ΔE00 色差。
   6. `usage.json`：原圖雜湊、網格、總豆數、空格數、使用色數、底板數與本地計量狀態。
   7. `report.md`：可直接閱讀的畫冊製作摘要。
2. 回覆必須列明：網格尺寸、實際用豆總數、空格數、使用色數、預估成品尺寸、底板數和輸出路徑。
3. 明確提醒：HEX 是螢幕參考值，MARD 色號才是購買核對依據；大批量購買前用實物色卡或手邊豆複核。ΔE00 越小代表螢幕參考色越接近，不代表實物材質相同。
4. 完整方法、資料來源與色差邊界見 `references/color-guide.md`。

## 5. 零安裝離線版

1. `tools/album-beads.html` 是單一檔案、免安裝、可離線執行的版本，與 Python 版輸出相同的七種交付檔案。
2. 使用方式：直接用瀏覽器開啟該檔案，選擇圖片，設定寬度與色數，按「開始轉換」，再下載需要的檔案。
3. 適用情境：使用者沒有 Python、需要手動轉換、或要在沒有命令列的環境使用。
4. 離線版同樣在本機運算，不上傳圖片、不連網、不含任何支付或憑證設定。
5. 離線版產生的 `usage.json` 會標記 `mode: offline-html` 與 `machine_pay.status: not_connected`，不得拿來當作付費證明。

## 6. 輸入輸出邊界與異常處理

1. 輸入：JPG、JPEG、PNG、WebP、BMP、GIF 的本機檔案；不接受影片或遠端網址。
2. 輸出：固定七種檔案，格式固定為 PNG、SVG、CSV（UTF-8 BOM）、JSON、Markdown。
3. 圖片無法解碼：停止並回報「無法解碼這張圖片」，不要輸出空白圖紙。
4. 所有像素皆透明：停止並回報「圖片所有格都是透明」，不要產生沒有內容的交付物。
5. 輸出資料夾已有內容：停止並請使用者指定新資料夾；未經明確允許不得覆蓋。
6. 參數超出範圍（寬高 1–300、色數 ≥ 0、豆徑 0.1–20 mm、備損 0–100%）：停止並回報具體參數問題。
7. 缺少 Pillow：先取得使用者允許再執行 `python -m pip install -r scripts/requirements.txt`；不得擅自改動系統 Python 環境。
8. 任何情況下都不臆造顏色號、顆數或付費狀態。
