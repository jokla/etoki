`frame-numbers.mp4` writes its frame number (0 to 59) in binary: 8 columns, white for 1, the lowest bit on the left. It has B-frames, the awkward case for finding an exact frame. Made with:

```bash
ffmpeg -f lavfi -i color=black:s=320x180:r=30:d=2 -vf "geq=lum='16+219*mod(floor(N/pow(2,floor(X*8/W))),2)':cb=128:cr=128" -c:v libx264 -bf 3 -g 30 -pix_fmt yuv420p -map_metadata -1 -fflags +bitexact -flags:v +bitexact frame-numbers.mp4
```

`frame-tones.mp4` is the same video with sound: 500 Hz in its first second, 1000 Hz in its second one. Made with:

```bash
ffmpeg -i frame-numbers.mp4 -f lavfi -i "aevalsrc='0.5*sin(2*PI*t*if(lt(t,1),500,1000))':s=44100:d=2" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 64k -fflags +bitexact -flags:a +bitexact -map_metadata -1 frame-tones.mp4
```

`frame-tones-late.mp4` is the same video with a sound track that only begins half a second into it: 500 Hz, from 0.5 s to 1.5 s. Made with:

```bash
ffmpeg -i frame-numbers.mp4 -itsoffset 0.5 -f lavfi -i "aevalsrc='0.5*sin(2*PI*t*500)':s=44100:d=1" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 64k -fflags +bitexact -flags:a +bitexact -map_metadata -1 frame-tones-late.mp4
```

`frame-numbers-top.mp4` writes the same bits in its top half only; its bottom half is grey. So a picture that is upside down, mirrored or turned shows it. Made with:

```bash
ffmpeg -f lavfi -i color=black:s=320x180:r=30:d=2 -vf "geq=lum='if(lt(Y,H/2),16+219*mod(floor(N/pow(2,floor(X*8/W))),2),126)':cb=128:cr=128" -c:v libx264 -bf 3 -g 30 -pix_fmt yuv420p -map_metadata -1 -fflags +bitexact -flags:v +bitexact frame-numbers-top.mp4
```
