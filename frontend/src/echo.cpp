#include <iostream>
int main()
{
    char c;
    while (std::cin.get(c)) std::cout.put(c);
    std::cout.flush();
    return std::cin.bad() || !std::cout;
}
