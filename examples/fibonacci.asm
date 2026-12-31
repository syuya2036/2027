# n を読み、フィボナッチ数列の最初の n 項を 1 行ずつ出力する。
INNUM 0 1 ROT              # a b n
DUP WHILE
  ROT DUP OUTNUM '\n' OUTCHR   # b n a  （a を出力）
  ROT SWAP OVER ADD        # n b a+b
  ROT 1 SUB                # b a+b n-1
  DUP
END
DROP DROP DROP
