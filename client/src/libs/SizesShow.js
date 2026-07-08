import React, { useEffect } from "react";

const sizes = [
  { code: "S", label: "Small" },
  { code: "M", label: "Medium" },
  { code: "L", label: "Large" },
  { code: "XL", label: "Extra Large" },
];

const SizesShow = ({ pSize, setPSize }) => {
  useEffect(() => {
    if (!pSize) {
      setPSize("M");
    }
  }, [pSize, setPSize]);

  return (
    <div className="ml-2 flex gap-2 items-center">
      {sizes.map(({ code, label }) => (
        <div
          key={code}
          title={label}
          onClick={() => setPSize(code)}
          className={`h-[28px] w-[28px] flex items-center justify-center text-xs font-semibold rounded-full border cursor-pointer duration-100 hover:scale-105 select-none
          ${
            pSize === code
              ? "bg-black text-white border-black scale-110"
              : "bg-white text-black/80 border-black/20"
          }`}
        >
          {code}
        </div>
      ))}
    </div>
  );
};

export default SizesShow;
