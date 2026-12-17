"use client";

import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { translateStaticCopy, type Locale } from "../lib/i18n";

function localizeNodes(node:ReactNode,locale:Locale):ReactNode {
  return Children.map(node,child=>{
    if(typeof child==="string")return translateStaticCopy(child,locale);
    if(!isValidElement(child))return child;
    const element=child as ReactElement<Record<string,unknown>>;
    const props={...element.props};
    if(typeof props.children!=="undefined")props.children=localizeNodes(props.children as ReactNode,locale);
    for(const attribute of ["placeholder","title","aria-label"]){
      if(typeof props[attribute]==="string")props[attribute]=translateStaticCopy(props[attribute] as string,locale);
    }
    return cloneElement(element,props);
  });
}

export default function LocalizedCopy({locale,children}:{locale:Locale;children:ReactNode}) {
  return <>{localizeNodes(children,locale)}</>;
}
