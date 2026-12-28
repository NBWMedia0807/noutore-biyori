<div class="static-page">
  <h1 class="page-title">著者情報</h1>

  <section class="section author-section">
    <div class="author-header">
      <div class="author-avatar">
        <img src="/logo.svg" alt="脳トレ日和 編集部" width="80" height="80" />
      </div>
      <div class="author-meta">
        <p class="author-name">脳トレ日和 編集部</p>
      </div>
    </div>
  </section>

  <section class="section">
    <h2>運営について</h2>
    <p>脳トレ日和は、合同会社NBWMediaが運営する無料のクイズメディアです。計算、マッチ棒、漢字、数字パズル、図形などの問題を、毎日お届けしています。</p>
  </section>

  <section class="section">
    <h2>クイズができるまで</h2>
    <p>記事の制作においてAIを活用しています。問題の作成や、問題文・ヒント・解説の文章づくりにAIを使っています。</p>
    <p>出題のルールは、編集部がジャンルごとに決めています。新しいジャンルや画像の形式は、見本を確認してから配信に加えています。</p>
  </section>

  <section class="section">
    <h2>検算と公開前の確認</h2>
    <ul>
      <li>計算クイズは、作成時にプログラムで式を計算し直しています。答えが一致した問題だけを採用しています。</li>
      <li>毎日作成する1問ずつのクイズ記事は、公開前に自動でチェックしています。文章や画像の欠け、同じタイトルの重複、表現ルールに合わない箇所などが見つかった記事は、公開を保留します。</li>
      <li>公開後も、表示や内容に問題がないか見直しています。</li>
    </ul>
  </section>

  <section class="section">
    <h2>誤りが見つかった場合</h2>
    <p>読者のみなさまからのご指摘も含め、問題・答え・解説に誤りが見つかった場合は、内容を確認したうえで修正します。問題として成り立たない場合は、記事を取り下げます。</p>
  </section>

  <section class="section">
    <h2>お問い合わせ</h2>
    <p>ご質問・ご意見・誤りのご指摘は、下記までお寄せください。記事のタイトルやURLを添えていただくと、確認がスムーズです。</p>
    <p>運営：合同会社NBWMedia（脳トレ日和 編集部）</p>
    <p>
      お問い合わせフォーム：<a href="https://noutorebiyori.com/contact">https://noutorebiyori.com/contact</a>
    </p>
  </section>

  <div class="back-to-home">
    <a href="/" class="back-button">TOPページに戻る</a>
  </div>
</div>

<style>
  .static-page {
    max-width: 760px;
    margin: 0 auto;
    padding: 2rem 1rem 3rem;
  }

  .page-title {
    font-size: 1.75rem;
    font-weight: 700;
    color: #1f2937;
    margin-bottom: 2rem;
    padding-bottom: 0.75rem;
    border-bottom: 2px solid #ffc107;
  }

  .section {
    margin-bottom: 2.5rem;
    padding-bottom: 2.5rem;
    border-bottom: 1px solid #e5e7eb;
  }

  .section:last-child {
    border-bottom: none;
  }

  .section h2 {
    font-size: 1.1rem;
    font-weight: 700;
    color: #1f2937;
    margin-bottom: 1rem;
    padding-left: 0.75rem;
    border-left: 3px solid #ffc107;
  }

  .section p {
    color: #4b5563;
    line-height: 1.8;
    margin: 0 0 0.75rem;
  }

  .section p:last-child {
    margin-bottom: 0;
  }

  .section ul {
    margin: 0;
    padding-left: 1.25rem;
    color: #4b5563;
    line-height: 1.8;
  }

  .section li + li {
    margin-top: 0.5rem;
  }

  .section a {
    color: #d97706;
    text-decoration: none;
    word-break: break-all;
  }

  .section a:hover {
    text-decoration: underline;
  }

  /* 著者カード */
  .author-header {
    display: flex;
    align-items: center;
    gap: 1.25rem;
  }

  .author-avatar {
    flex-shrink: 0;
    width: 72px;
    height: 72px;
    border-radius: 50%;
    overflow: hidden;
    background: #fef3c7;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px solid #fcd34d;
  }

  .author-avatar img {
    width: 52px;
    height: 52px;
    object-fit: contain;
  }

  .author-meta {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .author-name {
    font-size: 1.2rem;
    font-weight: 700;
    color: #1f2937;
    margin: 0;
  }

  .back-to-home {
    margin-top: 2.5rem;
    text-align: center;
  }

  .back-button {
    display: inline-block;
    padding: 0.65rem 2rem;
    border-radius: 999px;
    background: #fef3c7;
    color: #92400e;
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: none;
    border: 1px solid #fcd34d;
    transition: background 0.2s ease;
  }

  .back-button:hover {
    background: #fde68a;
  }

  @media (max-width: 600px) {
    .author-header {
      gap: 1rem;
    }

    .author-avatar {
      width: 60px;
      height: 60px;
    }

    .author-avatar img {
      width: 44px;
      height: 44px;
    }
  }
</style>
