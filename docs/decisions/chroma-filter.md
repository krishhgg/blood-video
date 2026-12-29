# The filter for chroma

**Decision: weights 1, 2, 1 across, and the mean of two rows down.** The column of the chroma sample counts twice and each neighbour once. Left of the picture, the first column repeats. The filter works on R, G and B, and the result is rounded once, as [media.md](../contracts/media.md) says.

4:2:0 video keeps one chroma sample for every two by two pixels. H.264 places it on the even column, half way between the two rows, unless the stream says otherwise. This filter is centred on that place. The Metal encoder's shader uses the same weights, so both encoders get the same picture.

## What it does to sharp edges

`pkg/yuv/compare_filters.py` converts sharp coloured edges to I420 and back, without a video codec. The numbers are the root mean square error in codes of 255, over the pixels near an edge.

- **Smooth player:** puts each chroma sample where H.264 says it is and blends between samples.
- **Simple player:** repeats each chroma sample over its two by two pixels.
- **ffmpeg** is version 6.1.1. Its default places chroma in the middle of the two columns, which is not where H.264 has it. "Left" sets the place of H.264 with `out_h_chr_pos=0:out_v_chr_pos=128`, and adds `accurate_rnd+full_chroma_inp+full_chroma_int`. Only those three are a fair comparison.

| Smooth player | **1-2-1** | box | one column | wide | ffmpeg default | ffmpeg bilinear, left | ffmpeg bicubic, left | ffmpeg lanczos, left |
|---|---|---|---|---|---|---|---|---|
| red to blue, even column | 34.8 | 37.3 | 37.3 | 34.2 | 37.3 | 34.8 | 33.3 | 32.7 |
| red to blue, odd column | 34.9 | 45.7 | 37.2 | 34.4 | 45.7 | 34.9 | 33.4 | 32.7 |
| red to green, even column | 39.3 | 41.2 | 41.2 | 39.0 | 41.2 | 39.3 | 37.7 | 36.9 |
| orange to navy, odd column | 16.4 | 22.6 | 15.2 | 16.1 | 22.6 | 16.4 | 16.1 | 15.9 |
| red to black, even column | 20.0 | 21.9 | 21.9 | 19.9 | 21.9 | 20.0 | 19.2 | 18.8 |
| red over blue, even row | 37.3 | 37.3 | 37.3 | 37.3 | 42.7 | 48.7 | 42.7 | 41.6 |
| red over blue, odd row | 58.9 | 58.9 | 58.9 | 58.9 | 55.2 | 58.9 | 55.2 | 53.8 |
| orange to navy, slanted | 16.6 | 18.3 | 16.0 | 16.1 | 18.2 | 17.1 | 15.8 | 15.5 |
| red lines on white, 1 of 7 | 30.5 | 30.9 | 34.2 | 29.7 | 30.9 | 30.5 | 29.7 | 29.4 |
| blue lines on black, 1 of 2 | 68.5 | 68.5 | 96.6 | 68.5 | 68.5 | 68.5 | 68.5 | 68.4 |
| **mean** | **35.7** | 38.2 | 39.6 | 35.4 | 38.4 | 36.9 | 35.2 | 34.6 |

| Simple player | **1-2-1** | box | one column | wide | ffmpeg default | ffmpeg bilinear, left | ffmpeg bicubic, left | ffmpeg lanczos, left |
|---|---|---|---|---|---|---|---|---|
| **mean of the same patterns** | **34.3** | 26.0 | 31.7 | 34.2 | 27.4 | 36.9 | 35.6 | 35.4 |

An earlier version of this page compared only with filters of ffmpeg in the middle position, and so made ffmpeg look worse than it is.

## Why this one

- **It never overshoots.** At an edge from red to black, its Cr goes 240, 156, 128 and stays between the two colours. ffmpeg's bicubic gives 244, 156, 124 and its lanczos 246, 156, 122, 129. Our wide filter goes down to 125. Such values are colours that the picture does not have.
- **Both encoders use it.** The Mac encoder has the same whole numbers, so a frame becomes the same YUV bytes on both systems.
- **It is close to the best.** On a smooth player, the wider filters are better by 0.3 to 1.1 of 35.7.
- **Colour stays in place.** The box filter takes the even column and the one after it, so its colour sits half a pixel off. That shows in the second row of the table.
- **One column alone is not enough.** Thin lines on odd columns lose all their colour.

## Where it loses

- **On a smooth player the wider filters are better:** lanczos 34.6, bicubic 35.2 and our wide one 35.4, against 35.7. They pay for it with overshoot.
- **On a simple player** the box filter is clearly better: 26.0 against 34.3. An edge on an even column comes back perfect there, and ours has a soft pixel. We follow the standard's sample position, not that player.
- **On an edge between rows it depends on the row.** We average two rows, and ffmpeg blends more. We win where the edge is on an even row, 37.3 against 41.6 to 48.7, and lose on an odd one, 58.9 against 53.8 at best.
- **No filter saves a one-pixel coloured line.** That is a limit of 4:2:0, and the table shows it.

A comparison with a video made by ffmpeg from the same frames will therefore show differences in chroma at coloured edges, and none in flat areas.
