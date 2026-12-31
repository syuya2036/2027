# n を読み、n! を出力する。値は任意精度なので 100! も正確に出る。
INNUM                      # n
1 SWAP                     # acc n
DUP WHILE
  DUP ROT MUL SWAP         # acc*n n
  1 SUB
  DUP
END
DROP
OUTNUM '\n' OUTCHR
