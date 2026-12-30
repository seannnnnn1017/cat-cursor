<p align="center"><img src="icon.png" width="128" alt="貓咪游標"></p>

# 貓咪游標 Cat Cursor

一隻會跟著滑鼠跑的小動物，住在你的 Mac 桌面上。

## 下載

到 [Releases](../../releases/latest) 下載 `cat-cursor-1.0.0-mac-arm64.dmg`。

- 只支援 Apple 晶片（M1 以後）的 Mac
- 設定為 macOS 12 以上可開啟，目前只在 macOS 27 測試過

## 安裝

1. 打開 DMG，把「貓咪游標」拖到「應用程式」。
2. 打開「貓咪游標」。app 沒有經過 Apple 公證，第一次會被 macOS 擋下。
3. 到「系統設定」→「隱私權與安全性」，往下捲，按「強制打開」。之後就能正常打開。

app 不會出現在 Dock，所有設定都在螢幕右上角的選單列圖示裡，結束也在那裡。

## 功能

- 六種動物：黑貓、賓士貓、橘貓、白鼬、雪貂、穿山甲
- 跟著滑鼠跑、點擊時出掌、滾輪時翻滾、拖曳時黏在物件上
- 自由活動：不跟滑鼠，自己散步、休息、玩玩具，也可以用滑鼠拎起來
- 玩具：毛線球、積木塔、老鼠車，可以個別收起
- 框選文字時會先到旁邊坐著
- 可以調整大小、打擊聲和叫聲音量
- 截圖和錄影時隱藏（預設開啟）

## 隱私

- 不需要任何系統授權，也不會連網。
- 打字反應只看系統累計的按鍵次數，讀不到你按了什麼鍵。

## 從原始碼編譯

需要 macOS、[Rust](https://rustup.rs) 和 Xcode Command Line Tools。

```bash
./app/build.sh
```

完成後，app 會在 `app/dist/貓咪游標.app`。

| 檔案 | 內容 |
|---|---|
| `cat-cursor.js` | 動物的動作、繪圖和跟隨滑鼠（Canvas 2D，沒有用其他套件） |
| `cat-toys.js` | 積木塔、老鼠車和物理碰撞 |
| `cat-sounds.js` | 貓叫聲和呼嚕聲 |
| `app/` | Mac app：Rust 主程式（`src/main.rs`）和畫面（`ui/overlay.html`） |
| `index.html` | 網頁版，直接用瀏覽器打開就能玩 |

## 聲音來源

[Cat Purr & Meow](https://opengameart.org/content/cat-purr-meow)，作者 Kerzoven，CC0。

## 授權

本專案（原始碼和安裝檔）採用 [PolyForm Noncommercial 1.0.0](LICENSE.md)，**禁止商業使用**。

- 可以：個人使用、學習、修改，以及免費分享原版或修改版。
- 不可以：販售，或用在任何商業用途。
- 分享時，請一併附上 [LICENSE.md](LICENSE.md)（或它的網址）和 [NOTICE](NOTICE) 裡的署名。

以上是摘要，以 [LICENSE.md](LICENSE.md) 的英文條款為準。貓叫聲是 CC0，不受這個限制。

---

**English** — A little animal that chases your mouse pointer on the Mac desktop. Apple silicon only. Download the DMG from [Releases](../../releases/latest) and drag the app to Applications. The app is not notarized, so on first launch go to System Settings → Privacy & Security and click **Open Anyway**. All settings are in the menu bar icon (menus are in Traditional Chinese). To build from source, install Rust and run `./app/build.sh`. Licensed under [PolyForm Noncommercial 1.0.0](LICENSE.md): you may use, modify and share it for noncommercial purposes only.
