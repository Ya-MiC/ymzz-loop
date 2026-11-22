# 顏色識別與 MARD 對應方法

## 1. 資料來源

1. 色卡資料：`maxcleme/beadcolors` 的 `raw/mard.csv`，MIT 授權。
2. 固定來源：https://github.com/maxcleme/beadcolors/tree/f97ff4283d03cef5cd7e1071a86f5892e0c0c61b
3. 原始 CSV SHA-256：`108a0118bc209e4a74fbfc2433c20a3b8ac6e8b91be0bbd412a1636ee05fb12b`。
4. 共 291 個色號。A、B、C、D、E、F、G、H、M 為 221 個經典色；P、Q、R、T、Y、ZG 為 70 個特殊效果色。
5. 原資料的顏色名稱與色號相同，因此產物不虛構中文官方色名。色系與效果欄位只用於分組篩選。

## 2. 轉換流程

1. 解碼圖片並轉為 RGBA。
2. 依目標網格以高品質 Lanczos 重採樣；一格代表一顆豆。
3. 預設將 alpha 小於 128 的格留空，其餘半透明像素先合成到指定背景色。
4. 把每格 sRGB 轉成 CIE Lab，再以 CIEDE2000（ΔE00）尋找色差最小的 MARD 色號。
5. 若限制最大色數，先在完整候選色盤統計各色使用頻率，保留用量最高的 N 色，再對全部像素重新匹配；最終使用色數不會超過 N。
6. `source_hex` 是重採樣後該格的實際 RGB；`mard_reference_hex` 是色卡資料的螢幕參考值。兩者都保留，避免把匹配結果誤當成原始顏色完全相同。

## 3. 用量定義

1. `grid_cells = width × height`。
2. `placed_beads` 只計算非空格的豆子；`blank_cells` 是透明留空格。
3. 每色顆數由逐格結果聚合，所有顏色顆數之和必須等於 `placed_beads`。
4. `spare_beads = ceil(count × spare_percent / 100)`。
5. `purchase_beads = count + spare_beads`。
6. `packs_to_buy = ceil(purchase_beads / pack_size)`。這是按「每色獨立同規格包裝」估算，不代表任何店鋪的實際庫存、售價或包裝。
7. 成品尺寸以 `格數 × bead_mm` 估算，未加入熨燙收縮、板針間距或外框。

## 4. 色差邊界

1. 螢幕 HEX 不是實體材質的量測保證。拍攝光源、螢幕、染整批次、透明度、熨燙和表面效果都會改變觀感。
2. ΔE00 只用於比較本資料集的 sRGB 參考色，不能證明不同品牌、材質或特殊效果可互換。
3. 經典色盤是預設選項；特殊效果色需要使用者主動選擇，避免把珠光或夜光豆誤配到普通圖案。
4. 大批量採購前，應以實體 MARD 色卡或手邊實豆複核。
