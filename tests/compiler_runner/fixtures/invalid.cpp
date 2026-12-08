template<class T> struct Broken { T value }
int main() { return Broken<int>{2}.value; }
