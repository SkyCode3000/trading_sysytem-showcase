import { EPSILON } from './math'

type Episode = {
  value: number
  durationMs: number
}

export const buildEpisodes = (values: number[], times: number[]) => {
  const runUps: Episode[] = []
  const drawdowns: Episode[] = []
  if (values.length < 2 || times.length !== values.length) {
    return { runUps, drawdowns }
  }

  let sign = 0
  let startIndex = 0
  let accumulated = 0

  const pushEpisode = (episodeSign: number, endIndex: number) => {
    if (!episodeSign || Math.abs(accumulated) <= EPSILON) return
    const durationMs = Math.max(0, times[endIndex] - times[startIndex])
    const episode = { value: Math.abs(accumulated), durationMs }
    if (episodeSign > 0) {
      runUps.push(episode)
    } else {
      drawdowns.push(episode)
    }
  }

  for (let index = 1; index < values.length; index += 1) {
    const delta = values[index] - values[index - 1]
    const nextSign = delta > EPSILON ? 1 : delta < -EPSILON ? -1 : 0
    if (nextSign === 0) continue
    if (sign === 0) {
      sign = nextSign
      startIndex = index - 1
      accumulated = delta
      continue
    }
    if (nextSign === sign) {
      accumulated += delta
      continue
    }
    pushEpisode(sign, index - 1)
    sign = nextSign
    startIndex = index - 1
    accumulated = delta
  }

  pushEpisode(sign, values.length - 1)
  return { runUps, drawdowns }
}
