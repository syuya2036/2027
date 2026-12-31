# n を読み、コラッツ数列を 1 に着くまで出力する。
INNUM
DUP 1 EQ 0 EQ WHILE
  DUP OUTNUM ' ' OUTCHR
  DUP 2 MOD                # n odd
  DUP IF SWAP 3 MUL 1 ADD SWAP END
  0 EQ IF 2 DIV END
  DUP 1 EQ 0 EQ
END
OUTNUM '\n' OUTCHR
