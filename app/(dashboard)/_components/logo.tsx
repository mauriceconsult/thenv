import Image from "next/image";

export const Logo = () => {
    return (
      <div>
        <Image
          src="/logo.svg"
          height={40}
          width={160}
          style={{ width: "auto", height: "40px" }} 
          alt="Maxnovate"
        />
      </div>
    );
}
 
