<script lang="ts">
  import type { Tag } from '../../lib/model';

  let { hasTrend, hasGoal, tags = [] }: { hasTrend: boolean; hasGoal: boolean; tags?: Tag[] } = $props();
</script>

<ul class="legend" aria-label="Legende">
  <li><svg width="18" height="10" aria-hidden="true"><circle cx="9" cy="5" r="3.5" class="lg-point" /></svg>Messwert</li>
  <li><svg width="22" height="10" aria-hidden="true"><path d="M1 5h20" class="lg-avg" /></svg>Ø 7 Tage</li>
  {#if hasTrend}
    <li><svg width="22" height="10" aria-hidden="true"><path d="M1 5h20" class="lg-trend" /></svg>Trend</li>
  {/if}
  {#if hasGoal}
    <li><svg width="22" height="10" aria-hidden="true"><path d="M1 5h20" class="lg-goal" /></svg>Ziel</li>
  {/if}
  {#each tags as t (t.id)}
    <li><span class="lg-band" style:background={t.color} aria-hidden="true"></span>{t.name}</li>
  {/each}
</ul>
