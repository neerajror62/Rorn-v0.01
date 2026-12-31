interface User {
  name: string;
  age: number;
}

const users: User[] = [{ name: "Asha", age: 21 }];
console.log(users.map((u) => u.name));
