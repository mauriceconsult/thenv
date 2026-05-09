import Image from "next/image";

export const Logo = () => {
    return (
      <div>
        {/* <Image height={130} width={130} alt="logo" src={"/logo.svg"}/> */}
        <Image
          src="/logo.svg"
          height={40}
          width={160}
          style={{ width: "auto" }}
          alt="Maxnovate"
        />
      </div>
    );
}
 
