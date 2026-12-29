# The filter for chroma

**Decision: weights 1, 2, 1 across, and the mean of two rows down.** The column of the chroma sample counts twice and each neighbour once. Left of the picture, the first column repeats. The filter works on R, G and B, and the result is rounded once, as [media.md](../contracts/media.md) says.

4:2:0 video keeps one chroma sample for every two by two pixels. H.264 places it on the even column, half way between the two rows, unless the stream says otherwise. This filter is centred on that place. The Metal encoder's shader uses the same weights, so both encoders get the same picture.

## What it does to sharp edges

`pkg/yuv/compare_filters.py` converts sharp coloured edges to I420 and back, without a video codec. The numbers are the root mean square error in codes of 255, over the pixels near an edge.

- **Smooth player:** puts each chroma sample where H.264 says it is and blends between samples.
- **Simple player:** repeats each chroma sample over its two by two pixels.
- **ffmpeg** is version 6.1.1 with its default settings. "Best" adds `accurate_rnd+full_chroma_inp+full_chroma_int`.

| Smooth player | **1-2-1** | box | one column | wide | ffmpeg | ffmpeg, best |
|---|---|---|---|---|---|---|
| red to blue, even column | 34.8 | 37.3 | 37.3 | 34.2 | 37.3 | 38.0 |
| red to blue, odd column | 34.9 | 45.7 | 37.2 | 34.4 | 45.7 | 44.0 |
| red to green, even column | 39.3 | 41.2 | 41.2 | 39.0 | 41.2 | 42.0 |
| orange to navy, odd column | 16.4 | 22.6 | 15.2 | 16.1 | 22.6 | 22.0 |
| red to black, even column | 20.0 | 21.9 | 21.9 | 19.9 | 21.9 | 22.2 |
| red over blue, odd row | 58.9 | 58.9 | 58.9 | 58.9 | 55.2 | 55.2 |
| orange to navy, slanted | 16.6 | 18.3 | 16.0 | 16.1 | 18.2 | 18.4 |
| red lines on white, 1 of 7 | 30.5 | 30.9 | 34.2 | 29.7 | 30.9 | 31.3 |
| blue lines on black, 1 of 2 | 68.5 | 68.5 | 96.6 | 68.5 | 68.5 | 68.5 |
| **mean** | **35.5** | 38.4 | 39.8 | 35.2 | 37.9 | 38.0 |

| Simple player | **1-2-1** | box | one column | wide | ffmpeg | ffmpeg, best |
|---|---|---|---|---|---|---|
| **mean of the same patterns** | **38.0** | 28.9 | 35.2 | 38.0 | 28.9 | 32.1 |

## Why this one

- **It is best where the player follows the standard**, apart from the wide filter, which gains only 0.3 and makes chroma overshoot at an edge.
- **Colour stays in place.** The box filter takes the even column and the one after it, so its colour sits half a pixel off. That shows in the second row of the table.
- **One column alone is not enough.** Thin lines on odd columns lose all their colour.

## Where it loses

- **On a simple player** the box filter is clearly better: 28.9 against 38.0. An edge on an even column comes back perfect there, and ours has a soft pixel. We follow the standard's sample position, not that player.
- **ffmpeg's default is the box filter across**, and it blends more rows down, so it does better on one of the nine patterns.
- **No filter saves a one-pixel coloured line.** That is a limit of 4:2:0, and the table shows it.

A comparison with a video made by ffmpeg from the same frames will therefore show differences in chroma at coloured edges, and none in flat areas.
