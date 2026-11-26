# 2 つの整数を読み、最大公約数をユークリッドの互除法で求める。
INNUM INNUM                # a b
DUP WHILE
  SWAP OVER MOD            # b a mod b
  DUP
END
DROP
OUTNUM '\n' OUTCHR
