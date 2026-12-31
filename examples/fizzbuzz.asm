# 1 から 100 までの FizzBuzz。
# ELSE がないので、出力したかどうかを done に覚えておく。
1                                          # i
DUP 101 LT WHILE
  0                                        # i done
  OVER 15 MOD 0 EQ IF "FizzBuzz" 1 ADD END
  DUP 0 EQ IF OVER 3 MOD 0 EQ IF "Fizz" 1 ADD END END
  DUP 0 EQ IF OVER 5 MOD 0 EQ IF "Buzz" 1 ADD END END
  0 EQ IF DUP OUTNUM END
  '\n' OUTCHR
  1 ADD
  DUP 101 LT
END
DROP
