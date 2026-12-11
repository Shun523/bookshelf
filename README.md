# わたしの本棚

読んだ本を木の本棚に並べて残す、ブラウザで動く読書記録アプリです。
「読んでる」「読んだ」「積読」の3段に、判型とページ数どおりの大きさの本が背表紙を見せて並びます。
本を押すと棚から抜き出されて表紙が開き、見開きのページに感想を書けます。

## いまできること

ログインなしで、端末のブラウザに保存して使えます。

- 3段の本棚 (本の高さ・厚みは判型とページ数から実寸の比で描く)
- 本を開く・閉じる動き、見開きの感想ページ (1秒ごとに自動保存)、見返しの蔵書票 (状態・読み終えた日・評価)
- スマホでは1ページずつ左右にめくる表示、上の取っ手を下へ引くと閉じる
- 並べ方 4種類 (入れた順・読み終えた順・著者の五十音順・色の順) と絞り込み (言葉・星の数)
- 手入力での追加、カメラや写真からのバーコード読み取り (ISBN)
- 書誌の手直し、本棚から出す (取り消せる。30日後に完全に消える)
- JSON でのバックアップ書き出し・読み込み
- ホーム画面に追加できる (PWA、オフラインで動く)

Supabase を設定すると、次も使えるようになります。

- メールのリンクか Google でのログインと、端末間の同期 (新しい変更を残す)
- 書名・著者名・ISBN での検索 (楽天ブックス、だめなら国立国会図書館サーチ)、表紙の色から背表紙の色を決める
- 本棚の共有リンク (/s/xxxxxxxxxx、検索エンジンには載せない)、リンクを止める、ほかの人の本棚を覚えておく
- 感想の公開と、同じ本を読んだほかの人の公開感想を読む (覚えた本棚の人を先に。表示しない・報告)

## 動かす

```sh
npm install
npm run dev          # 開発用
npm test             # テスト
npm run build        # 公開用 (dist/)
npm run build:artifact  # claude.ai の artifact 用 (dist-artifact/)
```

## 公開する (Cloudflare)

```sh
cp .env.example .env    # Supabase を使うときだけ値を入れる
npm run build
npx wrangler login
npx wrangler deploy     # wrangler.jsonc の設定で dist/ を配る
```

`public/_headers` で共有ページ (/s/*) に noindex を付けています。

## クラウド (Supabase) を使う

1. Supabase でプロジェクトを作る
2. `supabase/migrations/0001_init.sql` を SQL Editor で実行する (表・行ごとの規則・共有や公開感想の関数)
3. Authentication で、メールのリンクと Google のログインを有効にし、公開するURLを Redirect URLs に入れる
4. 検索の中継関数を入れる

   ```sh
   supabase functions deploy book-search
   supabase secrets set RAKUTEN_APP_ID=... RAKUTEN_ACCESS_KEY=... \
     RAKUTEN_REFERER=https://<公開するドメイン>/ ALLOWED_ORIGINS=https://<公開するドメイン>
   ```

5. `.env` に `VITE_SUPABASE_URL` と `VITE_SUPABASE_ANON_KEY` を入れてビルドし直す

楽天ウェブサービスのアプリ登録では、「許可されたWebサイト」に公開するドメインを入れてください。

## 作り

- React + TypeScript + Vite、動きは Motion、本の立体は CSS の3D変形
- 端末の保存は Dexie (IndexedDB)。使えない環境では一時的な保存に切り替える
- 同期は「送る列」に積んだ変更を送り、相手の変更を受け取る。同じ記録は updated_at の新しい方を残す
- `src/sync/claudeRemote.ts` は claude.ai の artifact として開いたときの保存先 (アカウントごとの場所)

## 出典

- 書誌データ: Supported by Rakuten Developers / 国立国会図書館サーチ
- フォント: しっぽり明朝、Zen角ゴシック New (SIL Open Font License)
- 見本の本はすべて著作権の切れた作品です
