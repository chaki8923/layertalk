/**
 * 観客用 Web の文言（日本語）。**こちらが正**で、`en.ts` は `Messages` 型で
 * 縛ってあるので訳し忘れ・余分なキー・引数の取り違えは tsc で落ちる。
 *
 * 表示言語は**ルームが持つ**（発表者がコントロール窓のトグルで決める）。観客側に
 * 切り替え UI は出さない。ルームがまだ分からない公開ページは Accept-Language で決める。
 */
export const ja = {
  meta: {
    // **Windows は 2026-10 のストア公開に合わせて足した。** 「Windows プレゼン」で探す人を
    // 取りこぼさないため。OS 名を消して短くする案もあったが、「Mac」は実際に効いている検索語なので残す。
    // title は検索結果でいちばん効くので、キャッチコピーではなく検索される語（コメント・質問・流す・Mac・
    // プレゼン）を入れる。キャッチコピー「会場の声を、スライドの上へ。」は LP の H1 が持っている。
    // 狙う検索語: 「プレゼン 盛り上げる」「LT 盛り上げる」「発表 盛り上げる」「スライド コメント 流す」。
    // 方法を探す検索は解説記事（/guides）が受け、LP は製品名と機能の検索を受ける。
    title: "LayerTalk | プレゼン・LTを盛り上げる、スライドにコメントを流すMac・Windowsアプリ",
    description: "プレゼンやLT、会議を盛り上げるMac・Windows用アプリ。発表中のスライドに、観客のコメント・質問・スタンプをリアルタイムで流せます。観客はQRか6文字コードで参加、アプリも登録も不要。PowerPoint・Keynote・Canvaなどそのまま使えます。",
    keywords: ["プレゼンテーション", "リアルタイムコメント", "質疑応答", "観客参加", "イベント運営", "スライドオーバーレイ"],
  },

  public: {
    mascot: {
      interact: (name: string) => `${name}をぷにっと動かす`,
      stopMotion: "動きを止める",
      startMotion: "動きを再開",
      reducedMotion: "動きを減らす設定中",
      names: { neutral: "キャラ", round: "丸いキャラ", tall: "縦長のキャラ", long: "横長のキャラ", flat: "平たいキャラ", lean: "傾いたキャラ", puff: "膨らんだキャラ" },
    },
    nav: {
      label: "公開ページ",
      features: "機能",
      howItWorks: "使い方",
      eventPass: "Event Pass",
      join: "参加する",
    },
    footer: {
      home: "LayerTalkについて",
      eventPass: "Event Pass",
      terms: "利用規約",
      privacy: "プライバシー",
      commerce: "特定商取引法に基づく表記",
      support: "お問い合わせ",
      label: "サイト情報・法務・サポート",
      copyright: "© 2026 LayerTalk",
    },
    /** 発表者アプリ（Mac App Store）への入口。LP・ヘッダ・Event Pass ページで使う。 */
    /**
     * 発表者アプリへの入口。LP・ヘッダ・ガイド末尾で使う。
     *
     * **ストアは2つある。** OS 判定はせず、各社の公式バッジを両方並べる（`StoreButtons`）。
     * `compact` はヘッダ専用で、ストアへ直接飛ばさず LP のヒーロー（`#hero`）へ送る
     * — ナビにボタンを2つ置くと詰まるため。
     * キー名が `appStore` のままなのは、改名すると4ファイルに波及するから。
     */
    appStore: {
      apple: "Mac App Storeで入手",
      microsoft: "Microsoft Storeで入手",
      compact: "アプリを入手",
      note: "macOS 13以降 ／ Windows 10 バージョン2004以降・無料でダウンロード",
    },
    /** 法務ページの見出し。英語版は `?lang=en`（`content/legal/locale.ts`）。 */
    legal: {
      eyebrow: "LayerTalk legal",
      effective: "施行日",
      updated: "最終更新日",
      toc: "目次",
      tocLabel: "この文書の目次",
      switchLanguage: "English",
      privacyTitle: "プライバシーポリシー | LayerTalk",
      privacyDescription: "LayerTalkにおける個人情報と利用データの取り扱いについてご案内します。",
      termsTitle: "利用規約 | LayerTalk",
      termsDescription: "LayerTalkおよびEvent Passの利用条件を定める利用規約です。",
    },
  },

  landing: {
    eyebrow: "Live audience, on your slides",
    titleLead: "会場の声を、",
    titleHighlight: "スライドの上へ。",
    description: "LayerTalkは、観客のコメント・質問・スタンプをプレゼン画面へリアルタイムに重ねる、macOS・Windows向けの参加型プレゼンツールです。",
    secondaryCta: "参加コードを入力",
    signals: ["観客アプリ不要", "QR・6文字コードで参加", "観客数の制限なし"],
    stage: {
      label: "LIVE SLIDE",
      status: "参加受付中",
      slideTitle: "アイデアは、会場で育つ。",
      slideBody: "コメントも質問も、プレゼンを止めずに。",
      comments: ["その視点、面白い！", "質問があります", "👏👏👏"],
      audience: "128 joined",
    },
    features: {
      eyebrow: "From their phone to your slides",
      title: "スマホからのひとことが、スライドに届く。",
      description: "観客は共有されたURLをブラウザで開くだけ。アプリのインストールも、会員登録もいりません。",
      audienceLabel: "観客のスマホ",
      screenLabel: "あなたの発表画面",
      comment: "そのアイデア、いいですね！",
      question: "具体例を聞いてみたいです",
      slideTitle: "今日のアイデア",
      diagramCaption: "スマホで送ったコメントやスタンプが、発表中のスライドにリアルタイムで表示されます。",
      items: [
        { title: "コメント", description: "「いいですね！」がスライドの上を流れる。" },
        { title: "質問", description: "「具体例を聞きたい」を質問として残せる。" },
        { title: "スタンプ", description: "拍手や「いいね」を、ワンタップで送れる。" },
      ],
    },
    worksWith: {
      eyebrow: "Works with anything",
      title: "PowerPointもKeynoteも、そのまま。",
      description: "PowerPointやKeynoteなど、いつもの資料を開いて発表するだけ。資料の変換も、プラグインの追加も不要です。全画面のスライドにもコメントが届きます。",
      toolsLabel: "重ねて使える発表ツールの例",
      tools: ["PowerPoint", "Keynote", "Google スライド", "Canva", "Notion"],
      trademark: "※ 各製品名は各社の商標です。",
      /** JSON-LD の `featureList` 専用。画面には出ない。 */
      featureName: "PowerPoint、Keynote、Google スライド、Canva、Notionなど、どの発表ツールの画面にも重ねて表示",
    },
    howItWorks: {
      eyebrow: "How it works",
      title: "開始を押して、URLを共有。それだけ。",
      steps: [
        { title: "「プレゼンを開始」を押す", description: "MacでLayerTalkを開いて、開始ボタンをクリック。あとはいつもどおり発表するだけ。" },
        { title: "URLを共有する", description: "「観客用URLをコピー」を押して、チャットなどで観客へ。共有するのは、このURLだけ。" },
      ],
      setup: "初回はMacアプリにサインインし、ルームを作成してください。",
      previewLabel: "操作イメージ",
      startButton: "プレゼンを開始",
      copyButton: "観客用URLをコピー",
      displayLabel: "表示モニター",
      displayValue: "主ディスプレイに追従",
      chatLabel: "会場のチャット",
      invitation: "コメントはこちらから！",
    },
    eventPass: {
      eyebrow: "Optional",
      title: "承認制などが必要なときは、Event Pass。",
      description: "購入した1ルームで7日間、承認制、NGワード、発表レポート、ブランド設定を利用し、入室パスコードを設定できます。",
      price: "2,980円",
      tax: "税込",
      duration: "1ルーム・7日間",
      cta: "Event Passの詳細を見る",
      // Mac App Store 版は Apple の価格表で価格が決まるので、上の「2,980円」と一致しない。
      // LP は App Store のマーケティング URL になるため、食い違いを放置しない。
      note: "購入はPresenterアプリから開始します。Mac App Store版の価格は、App Storeの表示に従います。",
    },
    finalCta: {
      title: "次のプレゼンで、試してみよう。",
    },
  },

  join: {
    title: "参加コードを入力",
    description: "発表者から共有された6文字の参加コードを入力してください。URLやQRコードから開く場合、コードの入力は不要です。",
    prompt: "発表者から共有された参加コードを入力してください",
    codeLabel: "参加コード",
    codeLength: (length: number) => `参加コードは${length}文字です`,
    submit: "参加する",
  },

  room: {
    notFound: "ルームが見つかりません",
    notFoundBody: (code: string) => `コード「${code}」のルームは存在しないか、終了しています。`,
    retype: "コードを入力し直す",
    connectFailed: "接続できませんでした",
    emptyTitle: "まだコメントがありません",
    emptyBody: "最初のひとことを送ってみましょう",
  },

  status: {
    connecting: "接続中",
    connected: "接続済み",
    disconnected: "切断",
  },

  sort: {
    label: "コメントの並び順",
    popular: "人気順",
    latest: "最新順",
  },

  composer: {
    asQuestion: "質問として投稿する",
    placeholderQuestion: "質問を入力",
    placeholderComment: "コメントを入力",
    sendQuestion: "質問を送信",
    sendComment: "コメントを送信",
    enterHint: "Enter で送信・Shift+Enter で改行",
    /** 投稿＝利用規約への同意（App Store 1.2）。リンクの位置が言語で違うので3つに分ける。 */
    consent: {
      before: "投稿すると",
      link: "利用規約",
      after: "に同意したものとみなします。不適切な投稿は削除され、投稿者は締め出されることがあります。",
    },
  },

  comment: {
    question: "質問",
    mine: "あなた",
    like: "いいね",
    unlike: "いいねを取り消す",
  },

  /**
   * 通報（App Store 1.2 の「不適切な内容を報告する手段」）。
   *
   * **Event Pass の有無に関わらず出す。** NG ワードと承認制は有料機能だが、通報と
   * 問い合わせ先は無料ルームでも必ず要る。理由は `report_content` の migration を参照。
   */
  report: {
    open: "この投稿を通報",
    openStamp: "このスタンプを通報",
    title: "通報する理由を選んでください",
    body: "発表者に通知され、内容を確認します。誰が通報したかは相手に伝わりません。",
    reasons: {
      offensive: "不適切・攻撃的な内容",
      harassment: "特定の人への嫌がらせ",
      spam: "スパム・宣伝",
      other: "その他",
    },
    cancel: "やめる",
    done: "通報しました",
    failed: "通報を送信できませんでした",
    /** 通報だけで消えない場合の逃げ道。1.2 は「連絡先を公開していること」も求める。 */
    contact: "運営に問い合わせる",
    /** カスタムスタンプは長押しで通報する。バーに通報ボタンを並べると列が2倍になるため。 */
    stampHint: "カスタムスタンプは長押しで通報できます",
  },

  stamp: {
    added: "スタンプを追加しました",
    confirmTitle: "この画像をスタンプにする",
    confirmBody: "このルームにいる全員が押せるようになります",
    cancel: "やめる",
    add: "追加する",
    send: (emoji: string) => `${emoji} を送る`,
    sendCustom: "カスタムスタンプを送る",
    addFromImage: "画像からスタンプを追加",
    roomFull: "カスタムスタンプは上限です",
  },
};
