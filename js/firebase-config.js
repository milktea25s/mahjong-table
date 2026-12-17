// Firebase の設定。docs/firebase-setup.md の手順で取得した値を貼る。
// null にすると「手元モード」（同じブラウザのタブ間だけで同期）で動く。
// この値は公開してよいもの。守りは database.rules.json のルールが担う。
export const firebaseConfig = {
  apiKey: "AIzaSyDx_CRfkYUHk0gDtVz7NBUW9AEkjkFNQ8g",
  authDomain: "mahjong-35207.firebaseapp.com",
  databaseURL: "https://mahjong-35207-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "mahjong-35207",
  appId: "1:371397613767:web:d88faf69a08b82e42f06e2",
};

// 例:
// export const firebaseConfig = {
//   apiKey: "AIza...",
//   authDomain: "xxxx.firebaseapp.com",
//   databaseURL: "https://xxxx-default-rtdb.asia-southeast1.firebasedatabase.app",
//   projectId: "xxxx",
//   appId: "1:...:web:...",
// };
