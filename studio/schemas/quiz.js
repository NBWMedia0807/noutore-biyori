// studio/schemas/quiz.js
import {defineArrayMember, defineField, defineType} from 'sanity'

import {youtubeId} from '../utils/youtube.js'

const hideVideo = ({document}) => document?.quizType !== 'youtube'

export default defineType({
  name: 'quiz',
  title: 'クイズ',
  type: 'document',
  validation: Rule => Rule.custom(doc => {
    if (doc?.quizType !== 'youtube' && !doc?._id?.endsWith('youtube-winter-quiz-7')) return true
    if (doc.quizType !== 'youtube' || doc.siteOnly !== true) return '動画記事は種別をYouTube、自社サイト限定をオンにしてください'
    if (!youtubeId(doc.youtubeUrl)) return '正しいYouTube動画URLまたは動画IDが必要です'
    if (doc.videoQuestions?.length !== 7) return '7問を入力してください'
    if (doc.videoTimingConfirmed !== true) return '公開版動画の開始時間・総時間へ更新し「公開版の開始時間・総時間を確認済み」をオンにしてください'
    return true
  }),

  // グループ設定（タブ切り替え）
  groups: [
    { name: 'content', title: 'コンテンツ', default: true },
    { name: 'publish', title: '公開設定' },
    { name: 'seo', title: 'SEO設定' }
  ],

  orderings: [
    {
      name: 'publishedDesc',
      title: '公開日時 (新しい順)',
      by: [
        { field: 'publishedAt', direction: 'desc' },
        { field: '_updatedAt', direction: 'desc' }
      ]
    },
    {
      name: 'publishedAsc',
      title: '公開日時 (古い順)',
      by: [
        { field: 'publishedAt', direction: 'asc' },
        { field: '_updatedAt', direction: 'asc' }
      ]
    }
  ],

  fields: [
    defineField({name: 'siteOnly', title: '自社サイト限定（外部フィードから除外）', type: 'boolean', group: 'publish'}),
    defineField({
      name: 'videoTimingConfirmed',
      title: '公開版の開始時間・総時間を確認済み',
      description: '下書き初期値はv6.1の仮時間です。公開版（v7）のtimelineで開始時間と総時間を差し替え、確認できたらオンにしてください（オフのままでは公開できません）。',
      type: 'boolean',
      group: 'publish',
      initialValue: false,
      hidden: hideVideo
    }),
    defineField({
      name: 'videoInternalNote',
      title: '動画記事用 非公開メモ（サイト非表示）',
      description: '編集部内の確認用メモです。仮時間であることの注記などを残せます（サイト・外部配信には一切表示されません）。',
      type: 'text',
      rows: 3,
      group: 'content',
      hidden: hideVideo
    }),
    defineField({name: 'youtubeUrl', title: 'YouTube動画URLまたは動画ID', type: 'string', group: 'content', hidden: hideVideo}),
    defineField({
      name: 'videoDuration',
      title: '動画の総時間（任意）',
      description: '例: 約8分（7分58秒）。公開版の尺に合わせて更新してください。空欄なら表示しません。',
      type: 'string',
      group: 'content',
      hidden: hideVideo
    }),
    defineField({
      name: 'videoQuestions', title: '動画の7問', type: 'array', group: 'content', hidden: hideVideo,
      of: [defineArrayMember({
        name: 'videoQuestion', type: 'object', title: '問題',
        fields: [
          defineField({name: 'label', title: '見出し', type: 'string', validation: R => R.required()}),
          defineField({
            name: 'start',
            title: '開始時間（分:秒）',
            description: '例: 00:14。下書き初期値はv6.1の仮時間のため、公開版（v7）確定後にtimelineから差し替えてください。',
            type: 'string',
            validation: R => R.required().regex(/^\d+:[0-5]\d$/)
          }),
          defineField({name: 'question', title: '紹介', type: 'text', validation: R => R.required()}),
          defineField({name: 'difficulty', title: '難易度', type: 'string'}),
          defineField({name: 'answer', title: '正解', type: 'string'}),
          defineField({name: 'explanation', title: '解説', type: 'text'})
        ]
      })]
    }),
    defineField({name: 'videoGuide', title: '動画への案内', type: 'array', of: [{type: 'string'}], group: 'content', hidden: hideVideo}),
    // ── 公開情報 ─────────────────────────
    defineField({
      name: 'publishedAt',
      title: '公開日',
      description:
        'サイトに表示される公開日です。日付だけを入力してください。Studio では日本時間 (Asia/Tokyo) で表示されます。',
      type: 'date',
      group: 'publish',
      options: {
        dateFormat: 'YYYY/MM/DD',
        calendarTodayLabel: '今日'
      },
      validation: (Rule) => Rule.required(),
      initialValue: () => {
        const now = new Date()
        const year = now.getFullYear()
        const month = String(now.getMonth() + 1).padStart(2, '0')
        const day = String(now.getDate()).padStart(2, '0')
        return `${year}-${month}-${day}`
      }
    }),

    // ── 基本情報 ─────────────────────────
    defineField({
      name: 'title',
      title: 'タイトル',
      type: 'string',
      group: 'content',
      // 配列で返すことで required(エラー) と clickbait検出(警告) を独立させる
      validation: (Rule) => [
        Rule.required(),
        Rule.custom((value) => {
          if (typeof value !== 'string') return true
          const CLICKBAIT_WORDS = ['衝撃', '判明', '信じられない', 'まさか', '驚愕', '緊急', 'やばい']
          const found = CLICKBAIT_WORDS.filter((w) => value.includes(w))
          if (found.length > 0) {
            return `このタイトルは Google Discover で降格される可能性があります（検出ワード: ${found.join('、')}）。内容に即した具体的なタイトルを推奨します。`
          }
          return true
        }).warning()
      ]
    }),
    defineField({
      name: 'slug',
      title: 'スラッグ',
      type: 'slug',
      options: {
        source: 'title',
        maxLength: 96,
        // スラッグの重複を防止する。
        // 重複すると /category/{categorySlug}/{slug} や RSS の item.link が
        // 別ドキュメントに解決され、SmartNews 等で「リンク先と記事内容が一致しない」
        // 事象や 404 が発生するため、公開・下書きを問わず一意であることを保証する。
        isUnique: async (slug, context) => {
          const { document, getClient } = context
          const client = getClient({ apiVersion: '2024-01-01' })
          const id = (document?._id || '').replace(/^drafts\./, '')
          const params = {
            draft: `drafts.${id}`,
            published: id,
            slug
          }
          const query =
            '!defined(*[_type == "quiz" && !(_id in [$draft, $published]) && slug.current == $slug][0]._id)'
          return client.fetch(query, params)
        }
      },
      group: 'content',
      validation: (Rule) => Rule.required()
    }),
    defineField({
      name: 'mainImage',
      title: 'メイン画像',
      description: '記事全体で利用する代表画像です。問題画像が自動的に使用されます。',
      type: 'image',
      options: { hotspot: true },
      group: 'content',
      readOnly: true,
      hidden: true
    }),

    // ── 問題 ─────────────────────────────
    defineField({
      name: 'problemImage',
      title: '問題画像',
      description: '一覧や詳細ページに表示される問題画像です。',
      type: 'image',
      options: { hotspot: true },
      group: 'content',
      validation: (Rule) => Rule.required()
    }),
    defineField({
      name: 'questionImage',
      title: '旧: 問題画像 (参照用)',
      description:
        '旧バージョンで登録された問題画像です。問題画像が未設定の場合はこちらを参照できます。再設定後は空欄のままで問題ありません。',
      type: 'image',
      options: { hotspot: true },
      group: 'content',
      readOnly: true,
      hidden: ({ document }) => {
        const ref = document?.questionImage?.asset?._ref
        return !(typeof ref === 'string' && ref.length > 0)
      }
    }),
    defineField({
      name: 'problemText',
      title: '問題の式・問題文（テキスト）',
      type: 'text',
      rows: 3,
      group: 'content',
      description: '問題画像に写っている式や問題文そのもの。答えは書かない。空なら非表示。'
    }),
    defineField({
      name: 'problemDescription',
      title: '問題文',
      type: 'array',
      group: 'content',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{ title: '標準', value: 'normal' }],
          lists: [],
          marks: {
            decorators: [
              { title: '太字', value: 'strong' },
              { title: '斜体', value: 'em' }
            ],
            annotations: []
          }
        })
      ]
    }),
    defineField({
      name: 'hints',
      title: 'ヒント（複数可）',
      description: '必要に応じて複数のヒントを追加できます。',
      type: 'array',
      group: 'content',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{ title: '標準', value: 'normal' }],
          lists: [],
          marks: {
            decorators: [
              { title: '太字', value: 'strong' },
              { title: '斜体', value: 'em' }
            ],
            annotations: []
          }
        })
      ]
    }),
    defineField({
      name: 'solvingFocusPoint',
      title: '着眼点',
      description:
        '問題ページの「解き方のヒント」カードに出す着眼点です。よくある間違いと両方入力したときだけ表示されます。空欄なら非表示です。',
      type: 'string',
      group: 'content'
    }),
    defineField({
      name: 'commonMistake',
      title: 'よくある間違い',
      description:
        '問題ページの「解き方のヒント」カードに出すよくある間違いです。着眼点と両方入力したときだけ表示されます。空欄なら非表示です。',
      type: 'string',
      group: 'content'
    }),
    // ── 解答 ─────────────────────────────
    defineField({
      name: 'answerImage',
      hidden: ({document}) => document?.quizType === 'youtube',
      title: '正解画像',
      type: 'image',
      options: { hotspot: true },
      group: 'content',
      validation: (Rule) => Rule.custom((image, {document}) => document?.quizType === 'youtube' || !!image?.asset || '正解画像が必要です')
    }),
    // Pinterest 用の縦長問題画像（1000x1500・答えなし）。マッチ棒クイズのみ自動生成。
    defineField({
      name: 'pinterestImage',
      title: 'Pinterest用画像（縦長・問題のみ）',
      type: 'image',
      group: 'content'
    }),
    defineField({
      name: 'answerExplanation',
      title: '正解への補足テキスト',
      type: 'array',
      group: 'content',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{ title: '標準', value: 'normal' }],
          lists: [],
          marks: {
            decorators: [
              { title: '太字', value: 'strong' },
              { title: '斜体', value: 'em' }
            ],
            annotations: []
          }
        })
      ]
    }),
    defineField({
      name: 'closingMessage',
      title: '締め文',
      type: 'array',
      group: 'content',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{ title: '標準', value: 'normal' }],
          lists: [],
          marks: {
            decorators: [
              { title: '太字', value: 'strong' },
              { title: '斜体', value: 'em' }
            ],
            annotations: []
          }
        })
      ]
    }),

    // ── SEO設定 ──────────────────────────
    defineField({
      name: 'seoTitle',
      title: 'SEOタイトル',
      description:
        '検索結果に表示されるタイトルです。空白の場合はクイズタイトルが使用されます。目安: 30〜60文字。',
      type: 'string',
      group: 'seo',
      // 配列で返すことで max文字数(警告) と clickbait検出(警告) を独立させる
      validation: (Rule) => [
        Rule.max(60).warning('SEOタイトルは60文字以内を推奨します。'),
        Rule.custom((value) => {
          if (typeof value !== 'string' || !value) return true
          const CLICKBAIT_WORDS = ['衝撃', '判明', '信じられない', 'まさか', '驚愕', '緊急', 'やばい']
          const found = CLICKBAIT_WORDS.filter((w) => value.includes(w))
          if (found.length > 0) {
            return `Google Discover で降格される可能性があります（検出ワード: ${found.join('、')}）。`
          }
          return true
        }).warning()
      ]
    }),
    defineField({
      name: 'seoDescription',
      title: 'メタディスクリプション',
      description:
        '検索結果に表示される説明文です。空白の場合は問題文から自動生成されます。目安: 70〜120文字。',
      type: 'text',
      rows: 3,
      group: 'seo',
      validation: (Rule) =>
        Rule.max(160).warning('メタディスクリプションは160文字以内を推奨します。')
    }),
    defineField({
      name: 'ogImage',
      title: 'OGP画像',
      description:
        'SNSシェア時に表示されるサムネイル画像です。⚠️ 1200×630px（1.91:1）の画像を使用してください。比率がズレると Discover カードの上下が切れて CTR が低下します。空白の場合は問題画像が自動使用されます。',
      type: 'image',
      options: { hotspot: true },
      group: 'seo',
      validation: (Rule) =>
        Rule.custom((image) => {
          if (!image?.asset?._ref) return true
          return 'OGP画像は 1200×630px（1.91:1）を推奨します。アップロード前にサイズを確認してください。'
        }).warning()
    }),
    defineField({
      name: 'imageType',
      title: '画像種別',
      description:
        'Google Discover での CTR に直結します。ストック写真はオリジナル画像より大幅に CTR が低下します。',
      type: 'string',
      group: 'seo',
      options: {
        list: [
          { title: '✅ オリジナル画像', value: 'original' },
          { title: '⚠️ ストック写真', value: 'stock' },
          { title: 'イラスト・図解', value: 'illustration' }
        ],
        layout: 'radio'
      },
      initialValue: 'original',
      validation: (Rule) =>
        Rule.custom((value) => {
          if (value === 'stock') {
            return 'ストック写真は Discover の CTR が著しく低下します。オリジナル画像への変更を強く推奨します。'
          }
          return true
        }).warning()
    }),
    defineField({
      name: 'relatedArticles',
      title: '関連記事',
      description:
        'JSON-LD の relatedLink に出力されます。同カテゴリの関連クイズを 3〜5 件選択してください。',
      type: 'array',
      group: 'seo',
      of: [
        {
          type: 'reference',
          to: [{ type: 'quiz' }],
          options: { disableNew: true }
        }
      ],
      validation: (Rule) => Rule.max(10).warning('関連記事は10件以内を推奨します。')
    }),

    // ── 著者 ─────────────────────────────
    defineField({
      name: 'author',
      title: '著者',
      type: 'reference',
      to: [{ type: 'author' }],
      weak: false,
      group: 'content',
      initialValue: async (context) => {
        const getClient = context?.getClient
        if (typeof getClient !== 'function') return undefined
        const client = getClient({apiVersion: '2024-01-01'})
        const found = await client.fetch(
          `*[_type == "author" && slug.current == "editorial-team"][0]{_id}`
        )
        if (!found?._id) return undefined
        return {_type: 'reference', _ref: found._id}
      }
    }),

    // ── カテゴリ ─────────────────────────
    defineField({
      name: 'category',
      title: 'カテゴリ',
      type: 'reference',
      to: [{ type: 'category' }],
      weak: false,
      group: 'content',
      validation: (Rule) => Rule.required()
    }),

    // ── 再公開フラグ ──────────────────────
    defineField({
      name: 'isRepublished',
      title: '再公開記事',
      type: 'boolean',
      group: 'publish',
      initialValue: false,
    }),

    // ── 公開審査ステータス ─────────────────
    // 「非公開化」を実現するための単一の判定軸。
    // publishedAt は日付でしか制御できず記事を隠せないため、この項目で明示的に制御する。
    // retracted にすると、サイト・カテゴリ一覧・sitemap・RSS(SmartNews/Merkystyle/TRILL)・
    // 関連記事・毎日の再公開バッチのすべてから即座に除外され、記事URLは 410 Gone を返す。
    defineField({
      name: 'reviewStatus',
      title: '公開審査ステータス',
      description:
        '「非公開（是正対象）」にすると、サイト・配信フィード・sitemap の全経路から除外され、記事URLは 410 Gone を返します。記事データは削除されないため、修正後に「公開可」へ戻せば復帰します。',
      type: 'string',
      group: 'publish',
      options: {
        list: [
          { title: '✅ 公開可', value: 'approved' },
          { title: '🕒 要確認（サイトには出ません）', value: 'needs_review' },
          { title: '🚫 非公開（是正対象）', value: 'retracted' }
        ],
        layout: 'radio'
      },
      initialValue: 'approved'
    }),
    defineField({
      name: 'retractedReason',
      title: '非公開の理由',
      description:
        '監査で検出した不備の内容を記録します（例: 別解あり 14-6=8 / 14-8=6、画像と本文の不一致）。SmartNews への説明資料の根拠になるため、具体的に残してください。',
      type: 'text',
      rows: 2,
      group: 'publish',
      hidden: ({ document }) =>
        document?.reviewStatus !== 'retracted' && document?.reviewStatus !== 'needs_review'
    }),
    defineField({
      name: 'retractedAt',
      title: '非公開にした日時',
      type: 'datetime',
      group: 'publish',
      readOnly: true,
      hidden: ({ document }) => !document?.retractedAt
    }),

    // ── クイズ種別 ───────────────────────
    defineField({
      name: 'quizType',
      title: 'クイズ種別',
      description: 'クイズの種類を選択してください。',
      type: 'string',
      group: 'content',
      options: {
        list: [
          { title: 'YouTube（7問）', value: 'youtube' },
          { title: 'マッチ棒', value: 'matchstick' },
          { title: '算数・数学', value: 'arithmetic' },
          { title: '漢字', value: 'kanji' },
          { title: '四字熟語・ことわざ', value: 'idiom' },
          { title: 'PCスキル', value: 'pc-skill' },
          { title: 'AIクイズ', value: 'ai-quiz' }
        ],
        layout: 'radio'
      }
    }),

    // ── 選択肢 ───────────────────────────
    defineField({
      name: 'choices',
      title: '選択肢',
      description: '選択肢形式のクイズの場合に入力してください。',
      type: 'array',
      group: 'content',
      of: [{ type: 'string' }]
    }),

    // ── 難易度・所要時間 ─────────────────
    defineField({
      name: 'difficulty',
      title: '難易度',
      description: 'カードに表示される難易度バッジ。未設定の場合は非表示になります。',
      type: 'string',
      group: 'content',
      options: {
        list: [
          { title: '⭐ やさしい', value: 'easy' },
          { title: '⭐⭐ ふつう', value: 'normal' },
          { title: '⭐⭐⭐ むずかしい', value: 'hard' }
        ],
        layout: 'radio'
      }
    }),
    defineField({
      name: 'readingTime',
      title: '所要時間（分）',
      description: '未設定の場合は問題文の文字数から自動算出されます（文字数÷600）。',
      type: 'number',
      group: 'content',
      // 配列で返すことで integer(エラー) と範囲チェック(警告) を独立させる
      validation: (Rule) => [
        Rule.integer(),
        Rule.min(1).max(60).warning('1〜60分の範囲で入力してください。')
      ]
    })
  ],

  preview: {
    select: {
      title: 'title',
      media: 'problemImage',
      fallbackMedia: 'questionImage',
      publishedAt: 'publishedAt',
      slug: 'slug.current'
    },
    prepare({title, media, fallbackMedia, publishedAt, slug}) {
      const safeTitle =
        typeof title === 'string' && title.trim().length > 0
          ? title
          : '（無題のクイズ）'

      const primaryMedia = media?.asset?._ref ? media : undefined
      const legacyMedia = fallbackMedia?.asset?._ref ? fallbackMedia : undefined
      const safeMedia = primaryMedia ?? legacyMedia

      let dateLabel = '公開日未設定'
      if (publishedAt) {
        const date = new Date(publishedAt)
        if (!Number.isNaN(date.getTime())) {
          const y = date.getFullYear()
          const m = String(date.getMonth() + 1).padStart(2, '0')
          const d = String(date.getDate()).padStart(2, '0')
          dateLabel = `${y}/${m}/${d}`
        }
      }

      const slugLabel = typeof slug === 'string' && slug ? `/${slug}` : 'スラッグ未設定'
      const subtitle = `${dateLabel}｜${slugLabel}`

      return {
        title: safeTitle,
        subtitle,
        media: safeMedia
      }
    }
  }
})
