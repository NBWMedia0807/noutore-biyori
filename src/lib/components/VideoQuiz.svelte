<script>
  import { youtubeId } from '../utils/youtube.js';
  export let doc;
  $: id = youtubeId(doc.youtubeUrl);
  $: questions = doc.videoQuestions ?? [];
  $: videoDuration = typeof doc.videoDuration === 'string' ? doc.videoDuration.trim() : '';
</script>

<section class="video-quiz">
  {#each doc.problemDescription ?? [] as block}
    <p>{block.children?.map(span => span.text).join('')}</p>
  {/each}
  {#if videoDuration}
    <p class="video-duration">動画の再生時間：{videoDuration}</p>
  {/if}
  {#if id}
    <iframe title={doc.title} src={'https://www.youtube-nocookie.com/embed/' + id}
      loading="lazy" referrerpolicy="strict-origin-when-cross-origin"
      allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
  {:else}
    <div class="video-placeholder" role="alert">
      <p class="video-placeholder__title">YouTube動画 未設定（埋め込み位置 16:9）</p>
      <p class="video-placeholder__note">公開前に YouTube の URL または動画 ID を設定してください。</p>
    </div>
  {/if}
  <h2>全7問の見どころ</h2>
  {#each questions as q, i}
    <h3>第{i + 1}問　{q.label} {q.difficulty ?? ''}</h3>
    <p><strong>{q.start}</strong>　{q.question}</p>
  {/each}
  {#each doc.videoGuide ?? [] as line}<p>{line}</p>{/each}
  {#if id}
    <a href={'https://www.youtube.com/watch?v=' + id} rel="noreferrer">YouTubeで動画を見る</a>
  {/if}
  {#if questions.some(q => q.answer)}
    <details>
      <summary>答えと解説を見る</summary>
      {#each questions as q, i}
        {#if q.answer}
          <h3>第{i + 1}問　<span class="video-answer">{q.answer}</span></h3>
          <p>{q.explanation ?? ''}</p>
        {/if}
      {/each}
    </details>
  {/if}
  {#each doc.closingMessage ?? [] as block}
    <p>{block.children?.map(span => span.text).join('')}</p>
  {/each}
</section>

<style>
  .video-quiz { min-width: 0; overflow-wrap: anywhere; font-size: 1rem; line-height: 1.85; }
  .video-duration { font-size: .95rem; font-weight: 700; color: #374151; margin: .75rem 0; }
  iframe { display: block; width: 100%; aspect-ratio: 16 / 9; height: auto; border: 0; }
  .video-placeholder {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: .4rem;
    width: 100%;
    aspect-ratio: 16 / 9;
    padding: 1rem;
    box-sizing: border-box;
    border: 2px dashed #b51e24;
    border-radius: 8px;
    background: #fff5f5;
    color: #b51e24;
    text-align: center;
    margin: .75rem 0 1.25rem;
  }
  .video-placeholder__title { margin: 0; font-weight: 700; font-size: 1rem; line-height: 1.5; }
  .video-placeholder__note { margin: 0; font-size: .9rem; line-height: 1.6; color: #7f1d1d; }
  p { margin: .65rem 0 1.2rem; }
  h2 { font-size: 1.35rem; margin: 1.5rem 0 .75rem; }
  h3 { font-size: 1.1rem; margin: 1rem 0 0; }
  details { margin: 1.25rem 0; }
  summary { cursor: pointer; padding: .75rem 0; font-weight: bold; }
  .video-answer { color: #b51e24; font-weight: bold; }
  a { text-decoration: underline; }
</style>
