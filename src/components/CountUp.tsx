import React, { useEffect, useState } from 'react'

interface CountUpProps {
  end: number
  duration?: number
  prefix?: string
  suffix?: string
  decimals?: number
}

export const CountUp: React.FC<CountUpProps> = ({
  end,
  duration = 800,
  prefix = '',
  suffix = '',
  decimals = 0,
}) => {
  const [value, setValue] = useState(0)

  useEffect(() => {
    let startTimestamp: number | null = null
    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp
      const progress = Math.min((timestamp - startTimestamp) / duration, 1)
      const current = progress * end
      setValue(current)
      if (progress < 1) {
        window.requestAnimationFrame(step)
      }
    }
    window.requestAnimationFrame(step)
  }, [end, duration])

  const formatted =
    decimals > 0
      ? value.toLocaleString('pt-BR', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : Math.round(value).toLocaleString('pt-BR')

  return (
    <span>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}
