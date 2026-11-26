# n を読み、n 以下の素数を試し割りで求めて 1 行ずつ出力する。
INNUM 2                                    # n i
OVER OVER SWAP 1 ADD LT WHILE              # i <= n の間
  1 2                                      # n i p d   （p: 素数かどうか、d: 割る数）
  DUP DUP MUL 3 PICK SWAP LT 0 EQ 2 PICK MUL
  WHILE                                    # d*d <= i かつ p の間
    2 PICK OVER MOD 0 EQ IF SWAP DROP 0 SWAP END
    1 ADD
    DUP DUP MUL 3 PICK SWAP LT 0 EQ 2 PICK MUL
  END
  DROP                                     # n i p
  IF DUP OUTNUM '\n' OUTCHR END
  1 ADD
  OVER OVER SWAP 1 ADD LT
END
DROP DROP
