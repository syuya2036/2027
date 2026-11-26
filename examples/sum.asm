# 個数 k と k 個の整数を読み、合計を出力する。
0 INNUM                    # s k
DUP WHILE
  SWAP INNUM ADD SWAP      # s+x k
  1 SUB
  DUP
END
DROP
OUTNUM '\n' OUTCHR
