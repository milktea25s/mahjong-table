# Firebase の準備（スマホ同士をつなぐため）

Firebase を設定しないと、このアプリは「手元モード」で動きます。
手元モードでは **同じブラウザのタブ同士でしか** 点数が同期しません（お試し・動作確認用）。
4人のスマホをつなぐには、下の手順で Firebase（Google の無料のデータ置き場）を用意します。

所要時間: 10分ほど。無料枠（Spark プラン）で足ります。

## 1. プロジェクトを作る

1. https://console.firebase.google.com/ を開き、Google アカウントでログイン
2. 「プロジェクトを作成」→ 名前は何でもよい（例: `mahjong-table`）
3. Google アナリティクスは「無効」でよい

## 2. Realtime Database を作る

1. 左のメニュー「構築」→「Realtime Database」→「データベースを作成」
2. 場所は「シンガポール（asia-southeast1）」が日本から近い
3. セキュリティルールは「ロックモード」で開始（次の手順で書き換える）

## 3. ルールを貼る

1. Realtime Database の「ルール」タブを開く
2. 中身をすべて消し、`database.rules.json` の中身を貼る
   - GitHub で見る場合: https://github.com/milktea25s/mahjong-table/blob/main/database.rules.json を開き、右上のコピーボタン
   - 自分のパソコンにある場合: リポジトリのいちばん上のフォルダーにある
3. 「公開」を押す

このルールでできること・できないこと:
- 6文字の部屋コードを知っている人は、その部屋を読める・操作を追加できる
- すでに書かれた操作の書き換え・削除はできない（取り消しも「取り消し」という操作の追加で行う）
- 部屋コードを知らない人に一覧を見られることはない
- ログインはないので、部屋コードを知っている人は誰でも操作できる（身内で使う前提）

## 4. 設定値を取ってくる

1. 左上「プロジェクトの概要」の右の歯車 →「プロジェクトの設定」→「マイアプリ」→ `</>`（ウェブ）を押す
   - 歯車が見つからないときは「プロジェクトの概要」のトップページで「アプリを追加」→ `</>` でも同じ
   - 作成時に「Quota exceeded」と出たら、数分待ってから1回だけ押し直す（押すたびに数え直しになる）
2. アプリ名は何でもよい。「Firebase Hosting」はチェック不要
3. 表示される `firebaseConfig = { ... }` の中身をコピー

## 5. アプリに貼る

`js/firebase-config.js` を開き、`null` のところを置き換えます。

```js
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "xxxx.firebaseapp.com",
  databaseURL: "https://xxxx-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "xxxx",
  appId: "1:...:web:...",
};
```

`databaseURL` が無いときは、Realtime Database の画面上部に出ている URL（`https://...firebasedatabase.app`）を書き足してください。

> この値は「秘密の鍵」ではありません。ウェブページに載せる前提の値で、守りは手順3のルールが担います。
> 公開リポジトリに置いて大丈夫です。

## 6. 確かめる

1. 変更をコミットして push する（GitHub Pages に1〜2分で反映）
2. スマホとパソコンなど別々の端末で同じ部屋を開き、片方でリーチすると、もう片方にすぐ出ることを確かめる
3. 片方の端末を機内モードにすると「再接続中」が出て、戻すと最新の点数に追いつくことを確かめる
