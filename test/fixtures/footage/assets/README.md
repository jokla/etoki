`frame-numbers.mp4` writes its frame number (0 to 59) in binary: 8 columns, white for 1, the lowest bit on the left. It has B-frames, the awkward case for finding an exact frame. Made with:

```bash
ffmpeg -f lavfi -i color=black:s=320x180:r=30:d=2 -vf "geq=lum='16+219*mod(floor(N/pow(2,floor(X*8/W))),2)':cb=128:cr=128" -c:v libx264 -bf 3 -g 30 -pix_fmt yuv420p -map_metadata -1 -fflags +bitexact -flags:v +bitexact frame-numbers.mp4
```
