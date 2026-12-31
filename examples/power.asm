# 2 の 256 乗。値の大きさに上限はない（処理系の既定の上限は 2^65536）。
1 256                      # acc k
DUP WHILE
  SWAP 2 MUL SWAP
  1 SUB
  DUP
END
DROP
OUTNUM '\n' OUTCHR
